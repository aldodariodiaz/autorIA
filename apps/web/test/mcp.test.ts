import { crearDb, knowledgeItems, tenants } from "@autoria/db";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { manejarMcp } from "../lib/mcp";

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

const TOKEN = "m".repeat(40);
let tenantId: string;
const deps = () => ({ db, token: TOKEN, tenantId: async () => tenantId });

// fetch que enruta al handler en memoria, sin levantar servidor HTTP.
const fetchLocal: typeof fetch = async (input, init) => manejarMcp(new Request(input, init), deps());

async function conectar(token = TOKEN) {
  const client = new Client({ name: "test", version: "0.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL("http://localhost/api/mcp"), {
    fetch: fetchLocal,
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE tenants, users CASCADE`);
  const [t] = await db.insert(tenants).values({ slug: "personal", nombre: "Personal" }).returning();
  tenantId = t!.id;
});

describe("MCP de AutorIA", () => {
  it("rechaza conexiones sin token válido", async () => {
    await expect(conectar("incorrecto")).rejects.toThrow();
  });

  it("expone las herramientas con el esquema del brief", async () => {
    const client = await conectar();
    const { tools } = await client.listTools();
    const enviar = tools.find((t) => t.name === "autoria_enviar_aporte");
    expect(enviar).toBeDefined();
    expect(enviar!.inputSchema.required).toEqual(expect.arrayContaining(["fuente", "titulo", "que_hice"]));
    expect(tools.map((t) => t.name)).toContain("autoria_listar_aportes");
    await client.close();
  });

  it("registra un aporte, es idempotente y lo lista", async () => {
    const client = await conectar();
    const args = {
      fuente: "claude-code",
      titulo: "Configuración centralizada de LLM",
      que_hice: "Moví la selección de modelos a una tabla.",
      no_mencionar: ["ClienteX"],
    };
    const r1 = await client.callTool({ name: "autoria_enviar_aporte", arguments: args });
    expect(JSON.stringify(r1.content)).toContain("Aporte registrado");
    const r2 = await client.callTool({ name: "autoria_enviar_aporte", arguments: args });
    expect(JSON.stringify(r2.content)).toContain("ya estaba registrado");

    const [fila] = await db.select().from(knowledgeItems);
    expect(fila?.brief.no_mencionar).toEqual(["ClienteX"]);
    expect(fila?.brief.autoria).toBe(1);

    const lista = await client.callTool({ name: "autoria_listar_aportes", arguments: {} });
    expect(JSON.stringify(lista.content)).toContain("Configuración centralizada de LLM");
    await client.close();
  });

  it("devuelve error de herramienta con argumentos inválidos sin registrar nada", async () => {
    const client = await conectar();
    const r = await client.callTool({ name: "autoria_enviar_aporte", arguments: { fuente: "claude-code" } });
    expect(r.isError).toBe(true);
    expect(await db.select().from(knowledgeItems)).toHaveLength(0);
    await client.close();
  });
});
