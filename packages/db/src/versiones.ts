import type { Borrador, Categoria } from "@autoria/contracts";
import { and, eq } from "drizzle-orm";
import type { Db } from "./client.ts";
import { contents, contentVersions, knowledgeItems } from "./schema.ts";

/** Borrador de una versión y la categoría de su aporte (define el diseño de la imagen). */
export async function versionParaDibujar(
  db: Db,
  tenantId: string,
  versionId: string,
): Promise<{ borrador: Borrador; categoria: Categoria | null } | null> {
  const [v] = await db
    .select({ borrador: contentVersions.borrador, categoria: knowledgeItems.categoria })
    .from(contentVersions)
    .innerJoin(contents, and(eq(contents.tenantId, contentVersions.tenantId), eq(contents.id, contentVersions.contentId)))
    .innerJoin(knowledgeItems, and(eq(knowledgeItems.tenantId, contents.tenantId), eq(knowledgeItems.id, contents.knowledgeItemId)))
    .where(and(eq(contentVersions.tenantId, tenantId), eq(contentVersions.id, versionId)));
  return v ?? null;
}
