import { and, eq, gte, lt, sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { aiUsage, publications } from "./schema.ts";

export type RegistroUso = {
  operacion: "redactar" | "extraer" | "disenar";
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
  tokensCacheLectura: number;
  tokensCacheEscritura: number;
};

/** Guarda el consumo de IA de un tenant. No hace nada si la lista está vacía. */
export async function registrarConsumoIa(
  db: Db,
  tenantId: string,
  usos: RegistroUso[],
  origen: { knowledgeItemId?: string; contentId?: string } = {},
): Promise<void> {
  if (!usos.length) return;
  await db.insert(aiUsage).values(usos.map((u) => ({ ...u, tenantId, ...origen })));
}

/** Inicio del mes en hora de Argentina (UTC−3, sin horario de verano) que contiene `d`, desplazado `meses`. */
export function inicioMesAr(d: Date, meses = 0): Date {
  const ar = new Date(d.getTime() - 3 * 3600_000);
  return new Date(Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth() + meses, 1, 3));
}

export type ResumenMes = {
  publicaciones: { canal: "linkedin" | "instagram"; cantidad: number }[];
  ia: { operacion: RegistroUso["operacion"]; modelo: string; llamadas: number; entrada: number; salida: number; cacheLectura: number; cacheEscritura: number }[];
  aportes: number;
};

/** Uso de un tenant en [desde, hasta): publicaciones confirmadas (unidad de cobro, ADR 0006) y consumo de IA. */
export async function resumenUso(db: Db, tenantId: string, desde: Date, hasta: Date): Promise<ResumenMes> {
  const pubs = await db
    .select({ canal: publications.canal, cantidad: sql<number>`count(*)::int` })
    .from(publications)
    .where(
      and(
        eq(publications.tenantId, tenantId),
        eq(publications.estado, "PUBLISHED"),
        gte(publications.publicadaEn, desde),
        lt(publications.publicadaEn, hasta),
      ),
    )
    .groupBy(publications.canal)
    .orderBy(publications.canal);
  const ia = await db
    .select({
      operacion: aiUsage.operacion,
      modelo: aiUsage.modelo,
      llamadas: sql<number>`count(*)::int`,
      entrada: sql<number>`coalesce(sum(${aiUsage.tokensEntrada}), 0)::int`,
      salida: sql<number>`coalesce(sum(${aiUsage.tokensSalida}), 0)::int`,
      cacheLectura: sql<number>`coalesce(sum(${aiUsage.tokensCacheLectura}), 0)::int`,
      cacheEscritura: sql<number>`coalesce(sum(${aiUsage.tokensCacheEscritura}), 0)::int`,
    })
    .from(aiUsage)
    .where(and(eq(aiUsage.tenantId, tenantId), gte(aiUsage.createdAt, desde), lt(aiUsage.createdAt, hasta)))
    .groupBy(aiUsage.operacion, aiUsage.modelo)
    .orderBy(aiUsage.operacion, aiUsage.modelo);
  const [ap] = await db
    .select({ n: sql<number>`count(distinct ${aiUsage.knowledgeItemId})::int` })
    .from(aiUsage)
    .where(and(eq(aiUsage.tenantId, tenantId), gte(aiUsage.createdAt, desde), lt(aiUsage.createdAt, hasta)));
  return { publicaciones: pubs, ia, aportes: ap?.n ?? 0 };
}

/**
 * Precios en US$ por millón de tokens (lista oficial de Anthropic, verificada 2026-12-23; caché de
 * 5 minutos). Actualizar si cambian o si se usa otro modelo.
 */
export const PRECIOS_MODELO: Record<string, { entrada: number; salida: number; cacheEscritura: number; cacheLectura: number }> = {
  "claude-opus-5-5": { entrada: 4, salida: 20, cacheEscritura: 5, cacheLectura: 0.2 },
  "claude-sonnet-5-5": { entrada: 2, salida: 10, cacheEscritura: 2.5, cacheLectura: 0.1 },
};

/** Costo en US$ de un consumo, o null si el modelo no tiene precio cargado. */
export function costoUsd(
  modelo: string,
  t: { entrada: number; salida: number; cacheLectura: number; cacheEscritura: number },
): number | null {
  // La API puede devolver el id con sufijo de fecha (claude-opus-5-5-2026...): se busca por prefijo.
  const clave = Object.keys(PRECIOS_MODELO).find((k) => modelo === k || modelo.startsWith(`${k}-`));
  if (!clave) return null;
  const p = PRECIOS_MODELO[clave]!;
  return (t.entrada * p.entrada + t.salida * p.salida + t.cacheEscritura * p.cacheEscritura + t.cacheLectura * p.cacheLectura) / 1_000_000;
}
