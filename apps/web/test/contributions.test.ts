import { crearDb, knowledgeItems, tenants } from "@autoria/db";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { config } from "../lib/config";
import { MAX_BYTES, recibirAporte } from "../lib/contributions";

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

const TOKEN = "t".repeat(40);
let tenantId: string;
const deps = () => ({ db, token: TOKEN, tenantId: async () => tenantId });

function post(body: string, { tipo = "application/json", token = TOKEN }: { tipo?: string; token?: string | null } = {}) {
  const headers: Record<string, string> = { "content-type": tipo };
  if (token !== null) headers.authorization = `Bearer ${token}`;
  return new Request("http://localhost/api/contributions", { method: "POST", headers, body });
}

const brief = { autoria: 1, fuente: "claude-code", titulo: "Brief de prueba", que_hice: "Algo concreto." };

beforeEach(async () => {
  await db.execute(sql`TRUNCATE tenants, users CASCADE`);
  const [t] = await db.insert(tenants).values({ slug: "personal", nombre: "Personal" }).returning();
  tenantId = t!.id;
});

describe("POST /api/contributions", () => {
  it("rechaza sin token o con token incorrecto", async () => {
    expect((await recibirAporte(post(JSON.stringify(brief), { token: null }), deps())).status).toBe(401);
    expect((await recibirAporte(post(JSON.stringify(brief), { token: "otro" }), deps())).status).toBe(401);
    expect(await db.select().from(knowledgeItems)).toHaveLength(0);
  });

  it("crea un aporte desde JSON y es idempotente", async () => {
    const r1 = await recibirAporte(post(JSON.stringify(brief)), deps());
    expect(r1.status).toBe(201);
    const b1 = (await r1.json()) as { id: string; creado: boolean };
    expect(b1.creado).toBe(true);

    const r2 = await recibirAporte(post(JSON.stringify(brief)), deps());
    expect(r2.status).toBe(200);
    expect(((await r2.json()) as { id: string }).id).toBe(b1.id);
  });

  it("acepta YAML con fuente por defecto «otro»", async () => {
    const yaml = "autoria: 1\ntitulo: Desde YAML\nque_hice: Probé el parser.";
    const r = await recibirAporte(post(yaml, { tipo: "text/yaml" }), deps());
    expect(r.status).toBe(201);
    const [fila] = await db.select().from(knowledgeItems);
    expect(fila?.fuente).toBe("otro");
  });

  it("devuelve 422 con problemas legibles si el brief es inválido", async () => {
    const r = await recibirAporte(post(JSON.stringify({ autoria: 1 })), deps());
    expect(r.status).toBe(422);
    const b = (await r.json()) as { problemas: string[] };
    expect(b.problemas).toContain("Falta el campo «titulo».");
  });

  it("devuelve 400 con JSON roto y 413 si excede el tamaño", async () => {
    expect((await recibirAporte(post("{no json"), deps())).status).toBe(400);
    expect((await recibirAporte(post("x".repeat(MAX_BYTES + 1)), deps())).status).toBe(413);
  });
});

describe("config", () => {
  it("rechaza token corto sin exponer su valor", () => {
    expect(() => config({ DATABASE_URL: "postgres://x", AUTORIA_API_TOKEN: "secreto-corto" })).toThrow(
      /AUTORIA_API_TOKEN/,
    );
    try {
      config({ DATABASE_URL: "postgres://x", AUTORIA_API_TOKEN: "secreto-corto" });
    } catch (e) {
      expect((e as Error).message).not.toContain("secreto-corto");
    }
  });
});
