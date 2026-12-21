import { validarBrief, type Brief } from "@autoria/contracts";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearDb } from "../src/client.ts";
import { listarAportes, obtenerAporte, registrarAporte } from "../src/knowledge.ts";
import { editorialProfiles, knowledgeItems, tenants } from "../src/schema.ts";
import { sembrar } from "../src/seed.ts";

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

function brief(titulo: string): Brief {
  const r = validarBrief({ autoria: 1, fuente: "claude-code", titulo, que_hice: "Contexto de prueba." });
  if (!r.ok) throw new Error(r.problemas.join("\n"));
  return r.brief;
}

let tenantA: string;
let tenantB: string;

beforeEach(async () => {
  await db.execute(sql`TRUNCATE tenants, users CASCADE`);
  const creados = await db
    .insert(tenants)
    .values([
      { slug: "a", nombre: "Tenant A" },
      { slug: "b", nombre: "Tenant B" },
    ])
    .returning();
  tenantA = creados[0]!.id;
  tenantB = creados[1]!.id;
});

describe("aislamiento entre tenants", () => {
  it("un tenant no obtiene ni lista aportes de otro", async () => {
    const { item } = await registrarAporte(db, tenantA, brief("Privado de A"));

    expect(await obtenerAporte(db, tenantA, item.id)).not.toBeNull();
    expect(await obtenerAporte(db, tenantB, item.id)).toBeNull();
    expect(await listarAportes(db, tenantB)).toHaveLength(0);
    expect((await listarAportes(db, tenantA)).map((i) => i.id)).toEqual([item.id]);
  });

  it("el mismo brief en dos tenants crea dos registros independientes", async () => {
    const a = await registrarAporte(db, tenantA, brief("Compartido"));
    const b = await registrarAporte(db, tenantB, brief("Compartido"));
    expect(a.creado && b.creado).toBe(true);
    expect(a.item.id).not.toBe(b.item.id);
  });

  it("perfiles de un tenant no son visibles desde otro", async () => {
    await sembrar(db, "owner@example.com");
    const filas = await db.select().from(editorialProfiles);
    expect(filas).toHaveLength(2);
    expect(filas.every((p) => p.tenantId !== tenantA && p.tenantId !== tenantB)).toBe(true);
  });
});

describe("idempotencia de aportes", () => {
  it("un brief duplicado no crea un segundo registro", async () => {
    const primero = await registrarAporte(db, tenantA, brief("Duplicado"));
    const segundo = await registrarAporte(db, tenantA, brief("Duplicado"));
    expect(segundo.creado).toBe(false);
    expect(segundo.item.id).toBe(primero.item.id);
  });

  it("envíos concurrentes del mismo brief (webhook repetido) dejan un solo registro", async () => {
    const resultados = await Promise.all(
      Array.from({ length: 5 }, () => registrarAporte(db, tenantA, brief("Concurrente"))),
    );
    expect(resultados.filter((r) => r.creado)).toHaveLength(1);
    expect(new Set(resultados.map((r) => r.item.id)).size).toBe(1);
    const filas = await db.select().from(knowledgeItems);
    expect(filas).toHaveLength(1);
  });
});

describe("seed", () => {
  it("es idempotente", async () => {
    const r1 = await sembrar(db, "Owner@Example.com");
    const r2 = await sembrar(db, "owner@example.com");
    expect(r1.tenantId).toBe(r2.tenantId);
    expect(await db.select().from(editorialProfiles)).toHaveLength(2);
  });
});
