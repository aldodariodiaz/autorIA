import { hashBrief, type Brief } from "@autoria/contracts";
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "./client.ts";
import { knowledgeItems, type KnowledgeItem, type OrigenAporte } from "./schema.ts";

// Toda función recibe tenantId explícito y filtra por él: no hay acceso sin tenant.

export async function registrarAporte(
  db: Db,
  tenantId: string,
  brief: Brief,
  opciones: { textoOriginal?: string; requiereExtraccion?: boolean; origen?: OrigenAporte } = {},
): Promise<{ item: KnowledgeItem; creado: boolean }> {
  const briefHash = hashBrief(brief);
  const [creado] = await db
    .insert(knowledgeItems)
    .values({
      tenantId,
      fuente: brief.fuente,
      titulo: brief.titulo,
      brief,
      briefHash,
      textoOriginal: opciones.textoOriginal,
      requiereExtraccion: opciones.requiereExtraccion ?? false,
      origen: opciones.origen,
      categoria: brief.categoria ?? null,
    })
    .onConflictDoNothing({ target: [knowledgeItems.tenantId, knowledgeItems.briefHash] })
    .returning();
  if (creado) return { item: creado, creado: true };

  const [existente] = await db
    .select()
    .from(knowledgeItems)
    .where(and(eq(knowledgeItems.tenantId, tenantId), eq(knowledgeItems.briefHash, briefHash)));
  if (!existente) throw new Error("Conflicto de idempotencia sin registro existente");
  return { item: existente, creado: false };
}

export async function obtenerAporte(db: Db, tenantId: string, id: string): Promise<KnowledgeItem | null> {
  const [item] = await db
    .select()
    .from(knowledgeItems)
    .where(and(eq(knowledgeItems.tenantId, tenantId), eq(knowledgeItems.id, id)));
  return item ?? null;
}

export async function listarAportes(
  db: Db,
  tenantId: string,
  { limite = 50, desde = 0 }: { limite?: number; desde?: number } = {},
): Promise<KnowledgeItem[]> {
  return db
    .select()
    .from(knowledgeItems)
    .where(eq(knowledgeItems.tenantId, tenantId))
    .orderBy(desc(knowledgeItems.recibidoEn), desc(knowledgeItems.id))
    .limit(Math.min(Math.max(limite, 1), 200))
    .offset(Math.max(desde, 0));
}
