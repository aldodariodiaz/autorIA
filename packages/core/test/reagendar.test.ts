import type { Redactor } from "@autoria/ai";
import { validarBrief, type Borrador, type Categoria } from "@autoria/contracts";
import { crearDb, publications, registrarAporte, sembrar } from "@autoria/db";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { aprobarVersion, obtenerContenido } from "../src/aprobacion.ts";
import { procesarAporte, tomarSiguienteAporte } from "../src/procesar.ts";
import { aplicarReagenda, ordenarPorCategoria, proponerReagenda, repeticiones } from "../src/reagendar.ts";

const c = (...cats: (Categoria | null)[]) => cats.map((categoria, i) => ({ id: i, categoria }));

describe("ordenarPorCategoria", () => {
  it("separa categorías iguales cuando se puede", () => {
    const orden = ordenarPorCategoria(c("arquitectura", "arquitectura", "arquitectura", "soluciones", "negocio"));
    expect(repeticiones(orden)).toBe(0);
    expect(orden.map((x) => x.categoria)).toEqual(["arquitectura", "soluciones", "arquitectura", "negocio", "arquitectura"]);
  });

  it("tiene en cuenta la última publicada y respeta el orden dentro de cada categoría", () => {
    const orden = ordenarPorCategoria(c("soluciones", "arquitectura", "soluciones"), "soluciones");
    expect(orden.map((x) => x.id)).toEqual([1, 0, 2]); // arquitectura primero; soluciones en su orden original
    expect(repeticiones(orden, "soluciones")).toBe(1); // inevitable: dos soluciones y un solo separador
  });

  it("si es todo la misma categoría no cambia el orden", () => {
    const items = c("negocio", "negocio", "negocio");
    expect(ordenarPorCategoria(items).map((x) => x.id)).toEqual([0, 1, 2]);
  });
});

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

const borrador: Borrador = {
  cuerpo: "Un concepto explicado con criterio.",
  hashtags: ["arquitectura"],
  placas: [],
  media_brief: "",
  imagen: { tipo: "frase", titulo: "Idea", subtitulo: "", carriles: [], columnas: [], destacado: "" },
  alt_text: "",
  afirmaciones: [],
  incertidumbres: [],
};
const redactor: Redactor = { redactar: async () => ({ borrador, modelo: "falso", promptVersion: "t@1" }) };

let tenantId: string;
const dia = (n: number) => new Date(Date.now() + n * 86_400_000);

/** Crea un contenido de LinkedIn con esa categoría, aprobado y programado para `cuando`. */
async function programado(titulo: string, categoria: Categoria, cuando: Date) {
  const r = validarBrief({ autoria: 1, fuente: "claude-code", titulo, que_hice: "Algo real.", categoria, canales: ["linkedin"] });
  if (!r.ok) throw new Error(r.problemas.join());
  await registrarAporte(db, tenantId, r.brief);
  const res = await procesarAporte(db, redactor, (await tomarSiguienteAporte(db))!);
  const contentId = res.canales[0]!.contentId!;
  const v = (await obtenerContenido(db, tenantId, contentId))!.versiones[0]!;
  await aprobarVersion(db, tenantId, { versionId: v.id, hash: v.hash, actor: "yo", programadaPara: cuando });
  return contentId;
}

const activas = () =>
  db
    .select({ contentId: publications.contentId, programadaPara: publications.programadaPara })
    .from(publications)
    .where(and(eq(publications.tenantId, tenantId), eq(publications.estado, "SCHEDULED")));

beforeEach(async () => {
  await db.execute(sql`TRUNCATE tenants, users CASCADE`);
  ({ tenantId } = await sembrar(db, "owner@example.com"));
});

describe("reagendar por categoría", () => {
  it("sin horarios configurados, intercala entre las mismas fechas y al aplicar reaprueba cada una", async () => {
    await db.execute(sql`UPDATE editorial_profiles SET horarios = '[]'`);
    const a1 = await programado("A1", "arquitectura", dia(1));
    const a2 = await programado("A2", "arquitectura", dia(2));
    const s1 = await programado("S1", "soluciones", dia(3));

    const [p] = await proponerReagenda(db, tenantId);
    expect(p!.segunHorarios).toBe(false);
    expect(p!.cambia).toBe(true);
    expect(p!.antes).toBe(1);
    expect(p!.despues).toBe(0);
    expect(p!.filas.map((f) => f.titulo)).toEqual(["A1", "S1", "A2"]);
    // Los horarios son los mismos de antes, en el mismo orden: solo cambia qué sale en cada uno.
    const horarios = p!.filas.map((f) => f.desde.getTime()).sort((x, y) => x - y);
    expect(p!.filas.map((f) => f.hasta.getTime())).toEqual(horarios);

    const cambios = p!.filas.map((f) => ({ publicationId: f.publicationId, desde: f.desde, hasta: f.hasta }));
    const r = await aplicarReagenda(db, tenantId, cambios, "yo");
    expect(r).toEqual({ aplicadas: 2, errores: [] });

    const porContenido = new Map((await activas()).map((x) => [x.contentId, x.programadaPara.getTime()]));
    expect(porContenido.get(a1)).toBe(p!.filas[0]!.hasta.getTime());
    expect(porContenido.get(s1)).toBe(p!.filas[1]!.hasta.getTime());
    expect(porContenido.get(a2)).toBe(p!.filas[2]!.hasta.getTime());

    // Cada fecha nueva quedó respaldada por una aprobación de la misma versión.
    const aprobadas = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM approvals WHERE nota = 'Reagendado'`);
    expect(aprobadas.rows[0]!.n).toBe(2);
    expect((await proponerReagenda(db, tenantId))[0]!.antes).toBe(0);
  });

  it("con horarios configurados, usa los próximos libres (un día habilitado más acerca todo)", async () => {
    await db.execute(sql`UPDATE editorial_profiles SET horarios = '[]'`);
    await programado("A1", "arquitectura", dia(2));
    await programado("A2", "arquitectura", dia(4));
    await programado("S1", "soluciones", dia(6));
    const todos = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia: d, hora: "09:00" }));
    await db.execute(sql`UPDATE editorial_profiles SET horarios = ${JSON.stringify(todos)}::jsonb WHERE canal = 'linkedin'`);

    const ahora = new Date();
    const [p] = await proponerReagenda(db, tenantId, ahora);
    expect(p!.segunHorarios).toBe(true);
    expect(p!.cambia).toBe(true);
    expect(p!.filas.map((f) => f.titulo)).toEqual(["A1", "S1", "A2"]);
    const h = p!.filas.map((f) => f.hasta.getTime());
    expect(h[0]! - ahora.getTime()).toBeGreaterThan(30 * 60_000);
    expect(h[0]! - ahora.getTime()).toBeLessThanOrEqual(86_400_000 + 30 * 60_000);
    expect([h[1]! - h[0]!, h[2]! - h[1]!]).toEqual([86_400_000, 86_400_000]); // días seguidos, misma hora

    const r = await aplicarReagenda(db, tenantId, p!.filas.map((f) => ({ publicationId: f.publicationId, desde: f.desde, hasta: f.hasta })), "yo", ahora);
    expect(r).toEqual({ aplicadas: 3, errores: [] });
    expect((await activas()).map((x) => x.programadaPara.getTime()).sort()).toEqual([...h].sort());
    expect((await proponerReagenda(db, tenantId))[0]!.cambia).toBe(false);
  });

  it("si el calendario cambió desde la propuesta, no aplica nada", async () => {
    await programado("A1", "arquitectura", dia(1));
    await programado("A2", "arquitectura", dia(2));
    await programado("S1", "soluciones", dia(3));
    const [p] = await proponerReagenda(db, tenantId);
    await db.execute(sql`UPDATE publications SET programada_para = programada_para + interval '1 hour' WHERE estado = 'SCHEDULED'`);
    const r = await aplicarReagenda(db, tenantId, p!.filas.map((f) => ({ publicationId: f.publicationId, desde: f.desde, hasta: f.hasta })), "yo");
    expect(r.aplicadas).toBe(0);
    expect(r.errores[0]).toMatch(/cambió/);
  });

  it("no toca lo que sale en menos de media hora", async () => {
    await programado("A1", "arquitectura", new Date(Date.now() + 10 * 60_000));
    await programado("A2", "arquitectura", dia(1));
    await programado("S1", "soluciones", dia(2));
    const [p] = await proponerReagenda(db, tenantId);
    expect(p!.filas.map((f) => f.titulo)).not.toContain("A1");
  });
});
