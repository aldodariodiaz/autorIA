import { ErrorRedaccion, type EntradaRedaccion, type Redactor } from "@autoria/ai";
import { hashCanonico, validarBrief, type Borrador } from "@autoria/contracts";
import {
  aiUsage,
  contents,
  contentVersions,
  crearDb,
  knowledgeItems,
  registrarAporte,
  sembrar,
  tenants,
} from "@autoria/db";

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { MAX_INTENTOS, procesarAporte, tomarSiguienteAporte } from "../src/procesar.ts";

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

function borrador(entrada: EntradaRedaccion, cuerpo?: string): Borrador {
  const carrusel = entrada.formato === "CAROUSEL";
  return {
    cuerpo: cuerpo ?? `Borrador para ${entrada.perfil.canal}: ${entrada.brief.titulo}`,
    hashtags: ["arquitectura"],
    placas: carrusel ? [1, 2, 3].map((n) => ({ titulo: `Placa ${n}`, texto: "..." })) : [],
    media_brief: "Diagrama",
    imagen: { tipo: "frase", titulo: "Idea", subtitulo: "", carriles: [], columnas: [], destacado: "" },
    alt_text: "Diagrama",
    afirmaciones: [],
    incertidumbres: [],
  };
}

/** Redactor falso que registra las llamadas y responde según una función. */
function redactorFalso(responder: (e: EntradaRedaccion, n: number) => Borrador | Error = (e) => borrador(e)) {
  const llamadas: EntradaRedaccion[] = [];
  const redactor: Redactor = {
    async redactar(entrada) {
      llamadas.push(entrada);
      const r = responder(entrada, llamadas.length);
      if (r instanceof Error) throw r;
      return { borrador: r, modelo: "falso", promptVersion: "test@1" };
    },
  };
  return { redactor, llamadas };
}

let tenantId: string;

/** Simula que pasó el tiempo de espera entre reintentos. */
const vencerEspera = () => db.execute(sql`UPDATE knowledge_items SET disponible_desde = now()`);

async function aporte(extra: Record<string, unknown> = {}) {
  const r = validarBrief({ autoria: 1, fuente: "claude-code", titulo: "Tema", que_hice: "Algo real.", ...extra });
  if (!r.ok) throw new Error(r.problemas.join());
  await registrarAporte(db, tenantId, r.brief);
  const item = await tomarSiguienteAporte(db);
  if (!item) throw new Error("no se tomó el aporte");
  return item;
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE tenants, users CASCADE`);
  ({ tenantId } = await sembrar(db, "owner@example.com"));
});

/** Redactor falso que informa consumo como la API real: siempre, y antes de fallar si toca fallar. */
function redactorConUso(fallar = false): Redactor {
  return {
    async redactar(entrada, ctx) {
      ctx?.alUsar?.({ operacion: "redactar", modelo: "falso", tokensEntrada: 1000, tokensSalida: 500, tokensCacheLectura: 800, tokensCacheEscritura: 0 });
      if (fallar) throw new ErrorRedaccion("Respuesta truncada por max_tokens");
      return { borrador: borrador(entrada), modelo: "falso", promptVersion: "test@1" };
    },
  };
}

describe("consumo de IA", () => {
  it("guarda el consumo de cada llamada con tenant y aporte", async () => {
    const item = await aporte();
    await procesarAporte(db, redactorConUso(), item);
    const usos = await db.select().from(aiUsage);
    expect(usos).toHaveLength(2); // un borrador por canal
    for (const u of usos) {
      expect(u.tenantId).toBe(tenantId);
      expect(u.knowledgeItemId).toBe(item.id);
      expect([u.operacion, u.tokensEntrada, u.tokensSalida, u.tokensCacheLectura]).toEqual(["redactar", 1000, 500, 800]);
    }
  });

  it("también guarda el consumo de una llamada que falla", async () => {
    const item = await aporte({ canales: ["linkedin"] });
    const r = await procesarAporte(db, redactorConUso(true), item);
    expect(r.estado).toBe("RECEIVED");
    expect(await db.select().from(aiUsage)).toHaveLength(1);
  });
});

describe("procesarAporte", () => {
  it("genera un borrador por canal con versión 1 hasheada y deja el aporte READY", async () => {
    const item = await aporte();
    const { redactor } = redactorFalso();
    const r = await procesarAporte(db, redactor, item);

    expect(r.estado).toBe("READY");
    expect(r.canales.map((c) => [c.canal, c.estado])).toEqual([
      ["linkedin", "PENDING_APPROVAL"],
      ["instagram", "PENDING_APPROVAL"],
    ]);
    const versiones = await db.select().from(contentVersions);
    expect(versiones).toHaveLength(2);
    for (const v of versiones) expect(v.hash).toBe(hashCanonico(v.borrador));
    const formatos = (await db.select().from(contents)).map((c) => c.formato).sort();
    expect(formatos).toEqual(["CAROUSEL", "TEXT_IMAGE"]);
  });

  it("reintenta una vez con correcciones si hay una fuga y queda limpio", async () => {
    const item = await aporte({ no_mencionar: ["ACME"], canales: ["linkedin"] });
    const { redactor, llamadas } = redactorFalso((e, n) => borrador(e, n === 1 ? "Trabajando con ACME..." : "Trabajando con un cliente..."));
    const r = await procesarAporte(db, redactor, item);

    expect(llamadas).toHaveLength(2);
    expect(llamadas[1]!.correcciones?.[0]).toMatch(/ACME/);
    expect(r.canales[0]!.estado).toBe("PENDING_APPROVAL");
    const [v] = await db.select().from(contentVersions);
    expect(v!.borrador.cuerpo).not.toMatch(/ACME/);
  });

  it("si la fuga persiste, el contenido queda CHANGES_REQUESTED y nunca PENDING_APPROVAL", async () => {
    const item = await aporte({ no_mencionar: ["ACME"], canales: ["linkedin"] });
    const { redactor } = redactorFalso((e) => borrador(e, "Con ACME"));
    const r = await procesarAporte(db, redactor, item);
    expect(r.canales[0]!.estado).toBe("CHANGES_REQUESTED");
    const [c] = await db.select().from(contents);
    expect(c!.estado).toBe("CHANGES_REQUESTED");
  });

  it("un error recuperable devuelve el aporte a RECEIVED y falla tras MAX_INTENTOS", async () => {
    await aporte({ canales: ["linkedin"] }).then(async (item) => {
      const { redactor } = redactorFalso(() => new ErrorRedaccion("timeout"));
      let r = await procesarAporte(db, redactor, item);
      expect(r.estado).toBe("RECEIVED");
      // Con espera exponencial no se reintenta enseguida.
      expect(await tomarSiguienteAporte(db)).toBeNull();
      const [esperando] = await db.select().from(knowledgeItems);
      expect(esperando!.disponibleDesde.getTime()).toBeGreaterThan(Date.now() + 30_000);
      for (let i = 1; i < MAX_INTENTOS; i++) {
        await vencerEspera();
        const otra = await tomarSiguienteAporte(db);
        r = await procesarAporte(db, redactor, otra!);
      }
      expect(r.estado).toBe("FAILED");
      const [k] = await db.select().from(knowledgeItems);
      expect(k!.intentos).toBe(MAX_INTENTOS);
      expect(k!.ultimoError).toBe("timeout");
    });
  });

  it("un error no recuperable falla de inmediato", async () => {
    const item = await aporte();
    const { redactor } = redactorFalso(() => new ErrorRedaccion("credenciales", false));
    expect((await procesarAporte(db, redactor, item)).estado).toBe("FAILED");
  });

  it("reprocesar no duplica contenidos (idempotente tras caída parcial)", async () => {
    const item = await aporte();
    // Falla en instagram después de crear linkedin.
    const primero = redactorFalso((e) => (e.perfil.canal === "instagram" ? new ErrorRedaccion("caída") : borrador(e)));
    expect((await procesarAporte(db, primero.redactor, item)).estado).toBe("RECEIVED");

    const segundo = redactorFalso();
    await vencerEspera();
    const r = await procesarAporte(db, segundo.redactor, (await tomarSiguienteAporte(db))!);
    expect(r.canales.map((c) => c.estado)).toEqual(["EXISTENTE", "PENDING_APPROVAL"]);
    expect(segundo.llamadas.map((l) => l.perfil.canal)).toEqual(["instagram"]);
    expect(await db.select().from(contents)).toHaveLength(2);
  });
});

describe("invariantes en la base", () => {
  it("las versiones de contenido son inmutables", async () => {
    await procesarAporte(db, redactorFalso().redactor, await aporte({ canales: ["linkedin"] }));
    await expect(db.update(contentVersions).set({ hash: "manipulado" })).rejects.toThrow();
  });

  it("un contenido no puede referenciar un aporte de otro tenant", async () => {
    const item = await aporte({ canales: ["linkedin"] });
    await procesarAporte(db, redactorFalso().redactor, item);
    const [otro] = await db.insert(tenants).values({ slug: "otro", nombre: "Otro" }).returning();
    const [c] = await db.select().from(contents);
    await expect(
      db.insert(contents).values({ ...c!, id: undefined, tenantId: otro!.id }),
    ).rejects.toThrow();
  });

  it("dos workers en paralelo nunca toman el mismo aporte", async () => {
    const r = validarBrief({ autoria: 1, fuente: "claude-code", titulo: "Único", que_hice: "x" });
    if (!r.ok) throw new Error();
    await registrarAporte(db, tenantId, r.brief);
    const tomados = await Promise.all(Array.from({ length: 5 }, () => tomarSiguienteAporte(db)));
    expect(tomados.filter(Boolean)).toHaveLength(1);
    const [k] = await db.select().from(knowledgeItems).where(eq(knowledgeItems.tenantId, tenantId));
    expect(k!.estado).toBe("PROCESSING");
  });
});
