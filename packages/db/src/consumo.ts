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
  ia: { operacion: RegistroUso["operacion"]; llamadas: number; entrada: number; salida: number; cacheLectura: number; cacheEscritura: number }[];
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
      llamadas: sql<number>`count(*)::int`,
      entrada: sql<number>`coalesce(sum(${aiUsage.tokensEntrada}), 0)::int`,
      salida: sql<number>`coalesce(sum(${aiUsage.tokensSalida}), 0)::int`,
      cacheLectura: sql<number>`coalesce(sum(${aiUsage.tokensCacheLectura}), 0)::int`,
      cacheEscritura: sql<number>`coalesce(sum(${aiUsage.tokensCacheEscritura}), 0)::int`,
    })
    .from(aiUsage)
    .where(and(eq(aiUsage.tenantId, tenantId), gte(aiUsage.createdAt, desde), lt(aiUsage.createdAt, hasta)))
    .groupBy(aiUsage.operacion)
    .orderBy(aiUsage.operacion);
  const [ap] = await db
    .select({ n: sql<number>`count(distinct ${aiUsage.knowledgeItemId})::int` })
    .from(aiUsage)
    .where(and(eq(aiUsage.tenantId, tenantId), gte(aiUsage.createdAt, desde), lt(aiUsage.createdAt, hasta)));
  return { publicaciones: pubs, ia, aportes: ap?.n ?? 0 };
}
