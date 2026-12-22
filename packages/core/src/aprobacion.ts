import { BorradorEditableSchema, hashCanonico, type Borrador, type Categoria } from "@autoria/contracts";
import {
  approvals,
  contents,
  contentVersions,
  editorialProfiles,
  knowledgeItems,
  publications,
  type Approval,
  type Content,
  type ContentVersion,
  type Db,
  type EditorialProfile,
  type Publication,
} from "@autoria/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import { revisarBorrador } from "./revision.ts";

export type CodigoError = "NO_ENCONTRADO" | "CONFLICTO" | "HASH_DISTINTO" | "NO_APROBABLE" | "INVALIDO";

export class ErrorDominio extends Error {
  readonly codigo: CodigoError;
  constructor(codigo: CodigoError, mensaje: string) {
    super(mensaje);
    this.name = "ErrorDominio";
    this.codigo = codigo;
  }
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

async function ultimaVersion(tx: Db | Tx, tenantId: string, contentId: string): Promise<ContentVersion | undefined> {
  const [v] = await tx
    .select()
    .from(contentVersions)
    .where(and(eq(contentVersions.tenantId, tenantId), eq(contentVersions.contentId, contentId)))
    .orderBy(desc(contentVersions.numero))
    .limit(1);
  return v;
}

async function bloquearContenido(tx: Tx, tenantId: string, contentId: string): Promise<Content> {
  const [c] = await tx
    .select()
    .from(contents)
    .where(and(eq(contents.tenantId, tenantId), eq(contents.id, contentId)))
    .for("update");
  if (!c) throw new ErrorDominio("NO_ENCONTRADO", "Contenido inexistente");
  return c;
}

export type ContenidoDetalle = {
  content: Content;
  aporte: { id: string; titulo: string; categoria: Categoria | null };
  perfil: Pick<EditorialProfile, "id" | "nombre" | "zonaHoraria" | "horarios">;
  versiones: ContentVersion[];
  decisiones: Approval[];
  aprobacionVigente: Approval | null;
  /** Última publicación (activa, publicada o cancelada), si hubo. */
  publicacion: Publication | null;
};

export async function obtenerContenido(db: Db, tenantId: string, contentId: string): Promise<ContenidoDetalle | null> {
  const [fila] = await db
    .select({
      content: contents,
      aporteId: knowledgeItems.id,
      titulo: knowledgeItems.titulo,
      categoria: knowledgeItems.categoria,
      perfil: {
        id: editorialProfiles.id,
        nombre: editorialProfiles.nombre,
        zonaHoraria: editorialProfiles.zonaHoraria,
        horarios: editorialProfiles.horarios,
      },
    })
    .from(contents)
    .innerJoin(
      knowledgeItems,
      and(eq(knowledgeItems.tenantId, contents.tenantId), eq(knowledgeItems.id, contents.knowledgeItemId)),
    )
    .innerJoin(
      editorialProfiles,
      and(eq(editorialProfiles.tenantId, contents.tenantId), eq(editorialProfiles.id, contents.profileId)),
    )
    .where(and(eq(contents.tenantId, tenantId), eq(contents.id, contentId)));
  if (!fila) return null;
  const versiones = await db
    .select()
    .from(contentVersions)
    .where(and(eq(contentVersions.tenantId, tenantId), eq(contentVersions.contentId, contentId)))
    .orderBy(desc(contentVersions.numero));
  const decisiones = await db
    .select()
    .from(approvals)
    .where(and(eq(approvals.tenantId, tenantId), eq(approvals.contentId, contentId)))
    .orderBy(desc(approvals.createdAt));
  const [publicacion] = await db
    .select()
    .from(publications)
    .where(and(eq(publications.tenantId, tenantId), eq(publications.contentId, contentId)))
    .orderBy(desc(publications.createdAt))
    .limit(1);
  return {
    content: fila.content,
    aporte: { id: fila.aporteId, titulo: fila.titulo, categoria: fila.categoria },
    perfil: fila.perfil,
    versiones,
    decisiones,
    aprobacionVigente: calcularVigente(fila.content, versiones[0], decisiones[0]),
    publicacion: publicacion ?? null,
  };
}

function calcularVigente(
  content: Content,
  ultima: ContentVersion | undefined,
  ultimaDecision: Approval | undefined,
): Approval | null {
  if (!ultima || !ultimaDecision) return null;
  const vigente =
    (content.estado === "APPROVED" || content.estado === "PUBLISHED") &&
    ultimaDecision.decision === "APPROVED" &&
    ultimaDecision.versionId === ultima.id &&
    ultimaDecision.hash === ultima.hash &&
    ultima.hash === hashCanonico(ultima.borrador);
  return vigente ? ultimaDecision : null;
}

/**
 * Aprobación que autoriza publicar el contenido HOY: la última decisión es APPROVED,
 * sobre la última versión y con hash coincidente (recalculado). Si no, null.
 */
export async function aprobacionVigente(db: Db, tenantId: string, contentId: string): Promise<Approval | null> {
  const d = await obtenerContenido(db, tenantId, contentId);
  return d?.aprobacionVigente ?? null;
}

export type FilaContenido = {
  id: string;
  canal: Content["canal"];
  formato: Content["formato"];
  estado: Content["estado"];
  aporteId: string;
  titulo: string;
  categoria: Categoria | null;
  actualizado: Date;
};

export async function listarContenidos(
  db: Db,
  tenantId: string,
  filtro: { estados?: Content["estado"][]; aporteIds?: string[] } = {},
): Promise<FilaContenido[]> {
  const condiciones = [eq(contents.tenantId, tenantId)];
  if (filtro.estados?.length) condiciones.push(inArray(contents.estado, filtro.estados));
  if (filtro.aporteIds?.length) condiciones.push(inArray(contents.knowledgeItemId, filtro.aporteIds));
  return db
    .select({
      id: contents.id,
      canal: contents.canal,
      formato: contents.formato,
      estado: contents.estado,
      aporteId: knowledgeItems.id,
      titulo: knowledgeItems.titulo,
      categoria: knowledgeItems.categoria,
      actualizado: contents.updatedAt,
    })
    .from(contents)
    .innerJoin(
      knowledgeItems,
      and(eq(knowledgeItems.tenantId, contents.tenantId), eq(knowledgeItems.id, contents.knowledgeItemId)),
    )
    .where(and(...condiciones))
    .orderBy(desc(contents.updatedAt))
    .limit(200);
}

/**
 * Crea una nueva versión (autor humano) a partir de la última. Concurrencia optimista:
 * si `baseVersionId` ya no es la última, falla con CONFLICTO. Invalida cualquier aprobación previa.
 */
export async function editarContenido(
  db: Db,
  tenantId: string,
  entrada: {
    contentId: string;
    baseVersionId: string;
    borrador: Borrador;
    actor: string;
    /** Versión generada por IA a pedido del usuario (p. ej. proponer imagen). Por defecto, humana. */
    ia?: { modelo: string; promptVersion: string };
  },
): Promise<ContentVersion> {
  const parsed = BorradorEditableSchema.safeParse(entrada.borrador);
  if (!parsed.success) throw new ErrorDominio("INVALIDO", "El borrador no cumple el esquema");
  const borrador = parsed.data;

  return db.transaction(async (tx) => {
    const content = await bloquearContenido(tx, tenantId, entrada.contentId);
    if (content.estado === "PUBLISHED") throw new ErrorDominio("NO_APROBABLE", "El contenido ya fue publicado");
    const ultima = await ultimaVersion(tx, tenantId, content.id);
    if (!ultima || ultima.id !== entrada.baseVersionId) {
      throw new ErrorDominio("CONFLICTO", "El contenido cambió mientras editabas; recargá y volvé a intentar");
    }
    const hash = hashCanonico(borrador);
    if (hash === ultima.hash) throw new ErrorDominio("INVALIDO", "No hay cambios respecto de la última versión");

    const [aporte] = await tx
      .select({ brief: knowledgeItems.brief })
      .from(knowledgeItems)
      .where(and(eq(knowledgeItems.tenantId, tenantId), eq(knowledgeItems.id, content.knowledgeItemId)));
    const revision = revisarBorrador(borrador, { brief: aporte!.brief, canal: content.canal, formato: content.formato });

    const [nueva] = await tx
      .insert(contentVersions)
      .values({
        tenantId,
        contentId: content.id,
        numero: ultima.numero + 1,
        borrador,
        hash,
        revision,
        autor: entrada.ia ? "IA" : "HUMANO",
        modelo: entrada.ia?.modelo ?? null,
        promptVersion: entrada.ia?.promptVersion ?? null,
      })
      .returning();
    await tx
      .update(contents)
      .set({ estado: revision.bloqueantes.length ? "CHANGES_REQUESTED" : "PENDING_APPROVAL" })
      .where(and(eq(contents.tenantId, tenantId), eq(contents.id, content.id)));
    await cancelarActivas(tx, tenantId, content.id, "Contenido editado: requiere una aprobación nueva");
    return nueva!;
  });
}

/** Cancela la publicación activa del contenido (si hay). */
export async function cancelarActivas(tx: Db | Tx, tenantId: string, contentId: string, motivo: string): Promise<void> {
  await tx
    .update(publications)
    .set({ estado: "CANCELLED", motivo })
    .where(
      and(
        eq(publications.tenantId, tenantId),
        eq(publications.contentId, contentId),
        // No se cancela una en PUBLISHING (el worker la está enviando): el índice único lo impide.
        inArray(publications.estado, ["SCHEDULED", "REMINDED", "UNKNOWN"]),
      ),
    );
}

type EntradaDecision = { versionId: string; hash: string; actor: string; nota?: string };

async function decidir(
  db: Db,
  tenantId: string,
  entrada: EntradaDecision & { programadaPara?: Date },
  decision: "APPROVED" | "REJECTED",
): Promise<Approval> {
  return db.transaction(async (tx) => {
    const [version] = await tx
      .select()
      .from(contentVersions)
      .where(and(eq(contentVersions.tenantId, tenantId), eq(contentVersions.id, entrada.versionId)));
    if (!version) throw new ErrorDominio("NO_ENCONTRADO", "Versión inexistente");
    const content = await bloquearContenido(tx, tenantId, version.contentId);

    const ultima = await ultimaVersion(tx, tenantId, content.id);
    if (ultima?.id !== version.id) {
      throw new ErrorDominio("CONFLICTO", "Solo se puede decidir sobre la última versión");
    }
    if (entrada.hash !== version.hash || version.hash !== hashCanonico(version.borrador)) {
      throw new ErrorDominio("HASH_DISTINTO", "La versión no coincide con la que revisaste");
    }
    if (content.estado === "PUBLISHED") throw new ErrorDominio("NO_APROBABLE", "El contenido ya fue publicado");
    if (decision === "APPROVED") {
      // APPROVED → APPROVED: reaprobación de la misma versión con otra ventana (reprogramar).
      if (content.estado !== "PENDING_APPROVAL" && content.estado !== "APPROVED") {
        throw new ErrorDominio("NO_APROBABLE", `No se puede aprobar un contenido en estado ${content.estado}`);
      }
      if (version.revision.bloqueantes.length) {
        throw new ErrorDominio("NO_APROBABLE", "La versión tiene bloqueantes de revisión");
      }
      if (entrada.programadaPara && entrada.programadaPara.getTime() < Date.now() - 60_000) {
        throw new ErrorDominio("INVALIDO", "La fecha de publicación ya pasó");
      }
      if (content.estado === "APPROVED") {
        const [previa] = await tx
          .select({ programadaPara: approvals.programadaPara })
          .from(approvals)
          .where(and(eq(approvals.tenantId, tenantId), eq(approvals.contentId, content.id)))
          .orderBy(desc(approvals.createdAt))
          .limit(1);
        if (!entrada.programadaPara || previa?.programadaPara?.getTime() === entrada.programadaPara.getTime()) {
          throw new ErrorDominio("NO_APROBABLE", "Ya está aprobada; para reprogramar elegí otra fecha");
        }
      }
    } else if (content.estado === "REJECTED") {
      throw new ErrorDominio("NO_APROBABLE", "El contenido ya está rechazado");
    }
    await cancelarActivas(
      tx,
      tenantId,
      content.id,
      decision === "APPROVED" ? "Reemplazada por una aprobación nueva" : "Contenido rechazado",
    );

    const [aprobacion] = await tx
      .insert(approvals)
      .values({
        tenantId,
        contentId: content.id,
        versionId: version.id,
        hash: version.hash,
        profileId: content.profileId,
        canal: content.canal,
        decision,
        actor: entrada.actor,
        nota: entrada.nota?.trim() || null,
        programadaPara: decision === "APPROVED" ? (entrada.programadaPara ?? null) : null,
      })
      .returning();
    await tx
      .update(contents)
      .set({ estado: decision === "APPROVED" ? "APPROVED" : "REJECTED" })
      .where(and(eq(contents.tenantId, tenantId), eq(contents.id, content.id)));
    if (decision === "APPROVED" && entrada.programadaPara) {
      await tx.insert(publications).values({
        tenantId,
        contentId: content.id,
        approvalId: aprobacion!.id,
        versionId: version.id,
        hash: version.hash,
        profileId: content.profileId,
        canal: content.canal,
        programadaPara: entrada.programadaPara,
      });
    }
    return aprobacion!;
  });
}

/** Aprueba la versión; con `programadaPara`, la aprobación autoriza esa ventana y crea la publicación. */
export const aprobarVersion = (db: Db, tenantId: string, entrada: EntradaDecision & { programadaPara?: Date }) =>
  decidir(db, tenantId, entrada, "APPROVED");

export const rechazarVersion = (db: Db, tenantId: string, entrada: EntradaDecision) =>
  decidir(db, tenantId, entrada, "REJECTED");
