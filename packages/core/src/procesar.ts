import { ErrorRedaccion, type ContextoIA, type Extractor, type Redactor, type UsoIA } from "@autoria/ai";
import { hashCanonico, type Formato } from "@autoria/contracts";
import {
  contents,
  contentVersions,
  editorialProfiles,
  knowledgeItems,
  registrarConsumoIa,
  type Db,
  type KnowledgeItem,
} from "@autoria/db";
import { and, asc, eq, sql } from "drizzle-orm";
import { revisarBorrador, type Revision } from "./revision.ts";

export const MAX_INTENTOS = 3;
/** Un aporte en PROCESSING más tiempo que esto se considera abandonado (worker caído). */
export const MINUTOS_ABANDONO = 10;
/** Espera antes del primer reintento; se multiplica por 4 en cada intento. */
export const ESPERA_BASE_MS = 60_000;

const FORMATO_POR_CANAL: Record<"linkedin" | "instagram", Formato> = {
  linkedin: "TEXT_IMAGE",
  instagram: "CAROUSEL",
};

/**
 * Reclama el siguiente aporte pendiente de forma atómica (FOR UPDATE SKIP LOCKED):
 * dos workers nunca toman el mismo aporte.
 */
export async function tomarSiguienteAporte(db: Db): Promise<KnowledgeItem | null> {
  const r = await db.execute<{ id: string; tenant_id: string }>(sql`
    UPDATE knowledge_items
       SET estado = 'PROCESSING', intentos = intentos + 1, updated_at = now()
     WHERE id = (
       SELECT id FROM knowledge_items
        WHERE (estado = 'RECEIVED' AND disponible_desde <= now())
           OR (estado = 'PROCESSING' AND updated_at < now() - make_interval(mins => ${MINUTOS_ABANDONO}))
        ORDER BY recibido_en
        LIMIT 1
        FOR UPDATE SKIP LOCKED
     )
     RETURNING id, tenant_id`);
  const fila = r.rows[0];
  if (!fila) return null;
  const [item] = await db
    .select()
    .from(knowledgeItems)
    .where(and(eq(knowledgeItems.tenantId, fila.tenant_id), eq(knowledgeItems.id, fila.id)));
  return item ?? null;
}

export type ResultadoCanal = {
  canal: "linkedin" | "instagram";
  estado: "PENDING_APPROVAL" | "CHANGES_REQUESTED" | "OMITIDO" | "EXISTENTE";
  contentId?: string;
  revision?: Revision;
  motivo?: string;
};

export type ResultadoProceso =
  | { itemId: string; titulo: string; estado: "READY"; canales: ResultadoCanal[] }
  | { itemId: string; titulo: string; estado: "RECEIVED" | "FAILED"; error: string; canales: ResultadoCanal[] };

async function generarCanal(
  db: Db,
  redactor: Redactor,
  item: KnowledgeItem,
  canal: "linkedin" | "instagram",
  ctx: ContextoIA,
): Promise<ResultadoCanal> {
  const [perfil] = await db
    .select()
    .from(editorialProfiles)
    .where(
      and(
        eq(editorialProfiles.tenantId, item.tenantId),
        eq(editorialProfiles.canal, canal),
        eq(editorialProfiles.estado, "ACTIVE"),
      ),
    )
    .orderBy(asc(editorialProfiles.nombre))
    .limit(1);
  if (!perfil) return { canal, estado: "OMITIDO", motivo: `No hay perfil editorial activo para ${canal}` };

  const [existente] = await db
    .select({ id: contents.id })
    .from(contents)
    .where(
      and(
        eq(contents.tenantId, item.tenantId),
        eq(contents.knowledgeItemId, item.id),
        eq(contents.profileId, perfil.id),
      ),
    );
  if (existente) return { canal, estado: "EXISTENTE", contentId: existente.id };

  const formato = FORMATO_POR_CANAL[canal];
  const entrada = { brief: item.brief, perfil, formato };
  let resultado = await redactor.redactar(entrada, ctx);
  let revision = revisarBorrador(resultado.borrador, { brief: item.brief, canal, formato });
  if (revision.bloqueantes.length) {
    // Un único reintento guiado por la revisión; si persiste, queda para corrección humana.
    resultado = await redactor.redactar({ ...entrada, correcciones: revision.bloqueantes }, ctx);
    revision = revisarBorrador(resultado.borrador, { brief: item.brief, canal, formato });
  }
  const estado = revision.bloqueantes.length ? "CHANGES_REQUESTED" : "PENDING_APPROVAL";

  const contentId = await db.transaction(async (tx) => {
    const [content] = await tx
      .insert(contents)
      .values({ tenantId: item.tenantId, knowledgeItemId: item.id, profileId: perfil.id, canal, formato, estado })
      .returning({ id: contents.id });
    await tx.insert(contentVersions).values({
      tenantId: item.tenantId,
      contentId: content!.id,
      numero: 1,
      borrador: resultado.borrador,
      hash: hashCanonico(resultado.borrador),
      revision,
      autor: "IA",
      modelo: resultado.modelo,
      promptVersion: resultado.promptVersion,
    });
    return content!.id;
  });
  return { canal, estado, contentId, revision };
}

/** Genera un borrador por canal del brief. Idempotente: reprocesar no duplica contenidos. */
export async function procesarAporte(
  db: Db,
  redactor: Redactor,
  itemOriginal: KnowledgeItem,
  opciones: { extractor?: Extractor } = {},
): Promise<ResultadoProceso> {
  const canales: ResultadoCanal[] = [];
  let item = itemOriginal;
  // Consumo de IA del aporte: se guarda al terminar, salga bien o mal (también cuesta lo que falla).
  const usos: UsoIA[] = [];
  const ctx: ContextoIA = { alUsar: (u) => usos.push(u) };
  const guardarConsumo = () => registrarConsumoIa(db, item.tenantId, usos, { knowledgeItemId: item.id });
  try {
    if (item.requiereExtraccion) item = await extraerBrief(db, item, opciones.extractor, ctx);
    for (const canal of item.brief.canales) canales.push(await generarCanal(db, redactor, item, canal, ctx));
  } catch (e) {
    await guardarConsumo();
    const mensaje = e instanceof Error ? e.message : String(e);
    const recuperable = !(e instanceof ErrorRedaccion) || e.recuperable;
    const estado = recuperable && item.intentos < MAX_INTENTOS ? "RECEIVED" : "FAILED";
    await db
      .update(knowledgeItems)
      .set({
        estado,
        ultimoError: mensaje.slice(0, 2000),
        // Espera exponencial: 1, 4, 16 minutos...
        disponibleDesde: new Date(Date.now() + ESPERA_BASE_MS * 4 ** (item.intentos - 1)),
      })
      .where(and(eq(knowledgeItems.tenantId, item.tenantId), eq(knowledgeItems.id, item.id)));
    return { itemId: item.id, titulo: item.titulo, estado, error: mensaje, canales };
  }
  await guardarConsumo();
  await db
    .update(knowledgeItems)
    .set({ estado: "READY", ultimoError: null })
    .where(and(eq(knowledgeItems.tenantId, item.tenantId), eq(knowledgeItems.id, item.id)));
  return { itemId: item.id, titulo: item.titulo, estado: "READY", canales };
}

/**
 * Convierte texto libre en brief completo (extractor IA). El hash original se conserva
 * como clave de idempotencia; los canales pedidos en el aporte se respetan.
 */
async function extraerBrief(
  db: Db,
  item: KnowledgeItem,
  extractor: Extractor | undefined,
  ctx: ContextoIA,
): Promise<KnowledgeItem> {
  if (!extractor) throw new ErrorRedaccion("El aporte requiere extracción y no hay extractor configurado", false);
  const { brief } = await extractor.extraer(item.textoOriginal ?? item.brief.que_hice, item.fuente, ctx);
  const completo = { ...brief, canales: item.brief.canales };
  const [actualizado] = await db
    .update(knowledgeItems)
    .set({ brief: completo, titulo: completo.titulo, categoria: completo.categoria ?? null, requiereExtraccion: false })
    .where(and(eq(knowledgeItems.tenantId, item.tenantId), eq(knowledgeItems.id, item.id)))
    .returning();
  return actualizado!;
}
