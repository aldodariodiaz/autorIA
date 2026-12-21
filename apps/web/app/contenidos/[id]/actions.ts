"use server";

import { BorradorSchema } from "@autoria/contracts";
import {
  aprobarVersion,
  cambiarCategoria,
  cancelarPublicacion,
  editarContenido,
  ErrorDominio,
  fechaEnZona,
  marcarPublicada,
  obtenerContenido,
  rechazarVersion,
  reintentarPublicacion,
} from "@autoria/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { sesion } from "@/lib/sesion";

const texto = (f: FormData, k: string) => String(f.get(k) ?? "");

function volver(contentId: string, params: Record<string, string>): never {
  revalidatePath(`/contenidos/${contentId}`);
  revalidatePath("/");
  revalidatePath("/calendario");
  redirect(`/contenidos/${contentId}?${new URLSearchParams(params)}`);
}

async function ejecutar(contentId: string, accion: () => Promise<unknown>, ok: string): Promise<never> {
  try {
    await accion();
  } catch (e) {
    if (e instanceof ErrorDominio) volver(contentId, { error: e.message });
    throw e;
  }
  volver(contentId, { ok });
}

/** Aprueba (o reprograma) con la fecha elegida, interpretada en la zona horaria del perfil. */
export async function aprobar(form: FormData): Promise<void> {
  const contentId = texto(form, "contentId");
  const { tenantId, actor } = await sesion();
  const d = await obtenerContenido(db(), tenantId, contentId);
  if (!d) volver(contentId, { error: "Contenido inexistente." });
  let programadaPara: Date;
  try {
    programadaPara = fechaEnZona(texto(form, "programada"), d.perfil.zonaHoraria);
  } catch {
    volver(contentId, { error: "Elegí fecha y hora de publicación." });
  }
  await ejecutar(
    contentId,
    () =>
      aprobarVersion(db(), tenantId, {
        versionId: texto(form, "versionId"),
        hash: texto(form, "hash"),
        actor,
        programadaPara,
      }),
    "Aprobada y programada. Te aviso por Telegram a esa hora.",
  );
}

export async function publicada(form: FormData): Promise<void> {
  const contentId = texto(form, "contentId");
  const { tenantId, actor } = await sesion();
  await ejecutar(
    contentId,
    () => marcarPublicada(db(), tenantId, { publicacionId: texto(form, "publicacionId"), actor, url: texto(form, "url") }),
    "Registrada como publicada.",
  );
}

export async function desprogramar(form: FormData): Promise<void> {
  const contentId = texto(form, "contentId");
  const { tenantId, actor } = await sesion();
  await ejecutar(
    contentId,
    () => cancelarPublicacion(db(), tenantId, { publicacionId: texto(form, "publicacionId"), actor }),
    "Publicación quitada del calendario. Podés reprogramarla cuando quieras.",
  );
}

export async function categoria(form: FormData): Promise<void> {
  const contentId = texto(form, "contentId");
  const { tenantId } = await sesion();
  await ejecutar(
    contentId,
    () => cambiarCategoria(db(), tenantId, texto(form, "aporteId"), texto(form, "categoria") || null),
    "Categoría actualizada.",
  );
}

export async function rechazar(form: FormData): Promise<void> {
  const contentId = texto(form, "contentId");
  const { tenantId, actor } = await sesion();
  await ejecutar(
    contentId,
    () =>
      rechazarVersion(db(), tenantId, {
        versionId: texto(form, "versionId"),
        hash: texto(form, "hash"),
        actor,
        nota: texto(form, "nota"),
      }),
    "Versión rechazada.",
  );
}

export async function editar(form: FormData): Promise<void> {
  const contentId = texto(form, "contentId");
  const baseVersionId = texto(form, "baseVersionId");
  const { tenantId, actor } = await sesion();
  const detalle = await obtenerContenido(db(), tenantId, contentId);
  const base = detalle?.versiones.find((v) => v.id === baseVersionId);
  if (!base) volver(contentId, { error: "La versión base ya no existe; recargá la página." });

  const placas = base.borrador.placas.map((p, i) => ({
    titulo: texto(form, `placa_titulo_${i}`) || p.titulo,
    texto: texto(form, `placa_texto_${i}`),
  }));
  const parsed = BorradorSchema.safeParse({
    ...base.borrador,
    cuerpo: texto(form, "cuerpo").replace(/\r\n/g, "\n").trim(),
    hashtags: texto(form, "hashtags")
      .split(/[\s,]+/)
      .map((h) => h.replace(/^#/, ""))
      .filter(Boolean),
    placas,
  });
  if (!parsed.success) volver(contentId, { error: "El borrador editado no es válido." });
  const borrador = parsed.data;
  await ejecutar(
    contentId,
    () => editarContenido(db(), tenantId, { contentId, baseVersionId, borrador, actor }),
    "Nueva versión creada. Revisala y aprobala.",
  );
}

/** Reconciliación: el usuario verificó que NO salió en la red y pide reintentar. */
export async function reintentar(form: FormData): Promise<void> {
  const contentId = texto(form, "contentId");
  const { tenantId, actor } = await sesion();
  await ejecutar(
    contentId,
    () => reintentarPublicacion(db(), tenantId, { publicacionId: texto(form, "publicacionId"), actor }),
    "Vuelve a la cola: se publica en el próximo minuto.",
  );
}
