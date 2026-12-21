import { CATEGORIAS, type Borrador, type Categoria } from "@autoria/contracts";
import {
  contents,
  editorialProfiles,
  knowledgeItems,
  publications,
  type Db,
  type Publication,
} from "@autoria/db";
import { and, asc, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { aprobacionVigente, ErrorDominio, obtenerContenido } from "./aprobacion.ts";
import { proximoHueco } from "./calendario.ts";

const ACTIVAS = ["SCHEDULED", "REMINDED"] as const;

/** Próximo hueco libre del perfil del contenido (ignora la publicación activa del propio contenido). */
export async function sugerirHueco(db: Db, tenantId: string, contentId: string, desde = new Date()): Promise<Date | null> {
  const d = await obtenerContenido(db, tenantId, contentId);
  if (!d) return null;
  const ocupadas = await db
    .select({ programadaPara: publications.programadaPara, contentId: publications.contentId })
    .from(publications)
    .where(
      and(
        eq(publications.tenantId, tenantId),
        eq(publications.profileId, d.perfil.id),
        or(inArray(publications.estado, [...ACTIVAS]), eq(publications.estado, "PUBLISHED")),
        gte(publications.programadaPara, new Date(desde.getTime() - 86_400_000)),
      ),
    );
  return proximoHueco(
    d.perfil,
    ocupadas.filter((o) => o.contentId !== contentId).map((o) => o.programadaPara),
    desde,
  );
}

export type FilaCalendario = {
  id: string;
  contentId: string;
  canal: Publication["canal"];
  perfil: string;
  zonaHoraria: string;
  titulo: string;
  categoria: Categoria | null;
  programadaPara: Date;
  estado: Publication["estado"];
  publicadaEn: Date | null;
  url: string | null;
};

/** Publicaciones activas y las publicadas en los últimos 30 días, en orden cronológico. */
export async function listarCalendario(db: Db, tenantId: string, ahora = new Date()): Promise<FilaCalendario[]> {
  return db
    .select({
      id: publications.id,
      contentId: publications.contentId,
      canal: publications.canal,
      perfil: editorialProfiles.nombre,
      zonaHoraria: editorialProfiles.zonaHoraria,
      titulo: knowledgeItems.titulo,
      categoria: knowledgeItems.categoria,
      programadaPara: publications.programadaPara,
      estado: publications.estado,
      publicadaEn: publications.publicadaEn,
      url: publications.url,
    })
    .from(publications)
    .innerJoin(contents, and(eq(contents.tenantId, publications.tenantId), eq(contents.id, publications.contentId)))
    .innerJoin(
      knowledgeItems,
      and(eq(knowledgeItems.tenantId, contents.tenantId), eq(knowledgeItems.id, contents.knowledgeItemId)),
    )
    .innerJoin(
      editorialProfiles,
      and(eq(editorialProfiles.tenantId, publications.tenantId), eq(editorialProfiles.id, publications.profileId)),
    )
    .where(
      and(
        eq(publications.tenantId, tenantId),
        or(
          inArray(publications.estado, [...ACTIVAS]),
          and(
            eq(publications.estado, "PUBLISHED"),
            gte(publications.publicadaEn, new Date(ahora.getTime() - 30 * 86_400_000)),
          ),
        ),
      ),
    )
    .orderBy(asc(publications.programadaPara))
    .limit(200);
}

/** Avisos de categoría repetida: dos publicaciones seguidas del mismo perfil con la misma categoría. */
export function categoriasRepetidas(filas: FilaCalendario[]): Set<string> {
  const repetidas = new Set<string>();
  const ultimaPorPerfil = new Map<string, FilaCalendario>();
  for (const f of filas) {
    const previa = ultimaPorPerfil.get(f.perfil);
    if (previa && f.categoria && previa.categoria === f.categoria) repetidas.add(f.id);
    ultimaPorPerfil.set(f.perfil, f);
  }
  return repetidas;
}

/**
 * Reclama los recordatorios vencidos (SCHEDULED → REMINDED) de forma atómica.
 * Si el aviso falla, `liberarRecordatorio` lo devuelve a SCHEDULED para reintentar.
 */
export async function tomarRecordatorios(db: Db, limite = 5): Promise<Publication[]> {
  const r = await db.execute<{ id: string; tenant_id: string }>(sql`
    UPDATE publications
       SET estado = 'REMINDED', recordada_en = now(), updated_at = now()
     WHERE id IN (
       SELECT id FROM publications
        WHERE estado = 'SCHEDULED' AND programada_para <= now()
        ORDER BY programada_para
        LIMIT ${limite}
        FOR UPDATE SKIP LOCKED
     )
     RETURNING id, tenant_id`);
  if (!r.rows.length) return [];
  return db
    .select()
    .from(publications)
    .where(inArray(publications.id, r.rows.map((x) => x.id)))
    .orderBy(asc(publications.programadaPara));
}

export async function liberarRecordatorio(db: Db, p: Publication): Promise<void> {
  await db
    .update(publications)
    .set({ estado: "SCHEDULED", recordadaEn: null })
    .where(and(eq(publications.tenantId, p.tenantId), eq(publications.id, p.id), eq(publications.estado, "REMINDED")));
}

/**
 * La publicación sigue autorizada: la aprobación vigente del contenido es la misma que la creó
 * (misma versión y hash). Si no, la cancela y devuelve false.
 */
export async function verificarAutorizacion(db: Db, p: Publication): Promise<boolean> {
  const vigente = await aprobacionVigente(db, p.tenantId, p.contentId);
  const ok = vigente !== null && vigente.id === p.approvalId && vigente.hash === p.hash && vigente.versionId === p.versionId;
  if (!ok) {
    await db
      .update(publications)
      .set({ estado: "CANCELLED", motivo: "La aprobación ya no está vigente" })
      .where(and(eq(publications.tenantId, p.tenantId), eq(publications.id, p.id), inArray(publications.estado, [...ACTIVAS])));
  }
  return ok;
}

/** Registra que el usuario publicó manualmente. Idempotente; exige aprobación vigente. */
export async function marcarPublicada(
  db: Db,
  tenantId: string,
  entrada: { publicacionId: string; actor: string; url?: string },
): Promise<Publication> {
  const url = entrada.url?.trim() || null;
  if (url && !/^https:\/\/\S+$/i.test(url)) throw new ErrorDominio("INVALIDO", "El enlace debe empezar con https://");
  const [p] = await db
    .select()
    .from(publications)
    .where(and(eq(publications.tenantId, tenantId), eq(publications.id, entrada.publicacionId)));
  if (!p) throw new ErrorDominio("NO_ENCONTRADO", "Publicación inexistente");
  if (p.estado === "PUBLISHED") return p;
  if (p.estado === "CANCELLED") throw new ErrorDominio("NO_APROBABLE", "La publicación fue cancelada");
  if (!(await verificarAutorizacion(db, p))) {
    throw new ErrorDominio("NO_APROBABLE", "La aprobación ya no está vigente: aprobá de nuevo antes de publicar");
  }
  return db.transaction(async (tx) => {
    const [actualizada] = await tx
      .update(publications)
      .set({ estado: "PUBLISHED", publicadaEn: new Date(), actor: entrada.actor, url })
      .where(and(eq(publications.tenantId, tenantId), eq(publications.id, p.id), inArray(publications.estado, [...ACTIVAS])))
      .returning();
    if (!actualizada) throw new ErrorDominio("CONFLICTO", "La publicación cambió; recargá la página");
    await tx
      .update(contents)
      .set({ estado: "PUBLISHED" })
      .where(and(eq(contents.tenantId, tenantId), eq(contents.id, p.contentId)));
    return actualizada;
  });
}

/** Quita la publicación del calendario; el contenido sigue aprobado y puede reprogramarse. */
export async function cancelarPublicacion(
  db: Db,
  tenantId: string,
  entrada: { publicacionId: string; actor: string },
): Promise<void> {
  const r = await db
    .update(publications)
    .set({ estado: "CANCELLED", motivo: `Cancelada por ${entrada.actor}` })
    .where(
      and(
        eq(publications.tenantId, tenantId),
        eq(publications.id, entrada.publicacionId),
        inArray(publications.estado, [...ACTIVAS]),
      ),
    )
    .returning({ id: publications.id });
  if (!r.length) throw new ErrorDominio("NO_ENCONTRADO", "No hay una publicación activa con ese id");
}

/** Último contenido publicado del perfil, para el aviso de repetición de categoría. */
export async function ultimaCategoriaPublicada(db: Db, tenantId: string, profileId: string): Promise<Categoria | null> {
  const [f] = await db
    .select({ categoria: knowledgeItems.categoria })
    .from(publications)
    .innerJoin(contents, and(eq(contents.tenantId, publications.tenantId), eq(contents.id, publications.contentId)))
    .innerJoin(
      knowledgeItems,
      and(eq(knowledgeItems.tenantId, contents.tenantId), eq(knowledgeItems.id, contents.knowledgeItemId)),
    )
    .where(
      and(
        eq(publications.tenantId, tenantId),
        eq(publications.profileId, profileId),
        or(inArray(publications.estado, [...ACTIVAS]), eq(publications.estado, "PUBLISHED")),
      ),
    )
    .orderBy(desc(publications.programadaPara))
    .limit(1);
  return f?.categoria ?? null;
}

const NOMBRE_CANAL = { linkedin: "LinkedIn", instagram: "Instagram" } as const;

/**
 * Mensajes del recordatorio por Telegram: 1) aviso con enlace al panel (y las placas, si es
 * carrusel); 2) el texto exacto a pegar, solo, para copiarlo de un toque.
 */
export function mensajesRecordatorio(
  p: Pick<Publication, "canal" | "contentId">,
  titulo: string,
  borrador: Borrador,
  baseUrl: string,
): [string, string] {
  const enlace = `${baseUrl}/contenidos/${p.contentId}`;
  const aviso = [`Hora de publicar en ${NOMBRE_CANAL[p.canal]}: «${titulo}»`];
  if (borrador.placas.length) {
    aviso.push("", "Placas del carrusel:");
    borrador.placas.forEach((pl, i) => aviso.push(`${i + 1}. ${pl.titulo} — ${pl.texto}`));
  }
  aviso.push("", "Te mando el texto en el próximo mensaje. Cuando lo publiques, marcalo acá:", enlace);
  const hashtags = borrador.hashtags.map((h) => `#${h}`).join(" ");
  return [aviso.join("\n"), hashtags ? `${borrador.cuerpo}\n\n${hashtags}` : borrador.cuerpo];
}

/** Corrige la categoría editorial del aporte (la columna manda; el brief original no se toca). */
export async function cambiarCategoria(db: Db, tenantId: string, aporteId: string, categoria: string | null): Promise<void> {
  if (categoria !== null && !(CATEGORIAS as readonly string[]).includes(categoria)) {
    throw new ErrorDominio("INVALIDO", "Categoría desconocida");
  }
  const r = await db
    .update(knowledgeItems)
    .set({ categoria: categoria as Categoria | null })
    .where(and(eq(knowledgeItems.tenantId, tenantId), eq(knowledgeItems.id, aporteId)))
    .returning({ id: knowledgeItems.id });
  if (!r.length) throw new ErrorDominio("NO_ENCONTRADO", "Aporte inexistente");
}
