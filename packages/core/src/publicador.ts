import type { Borrador, Categoria } from "@autoria/contracts";
import type { Db, Publication, SocialAccount } from "@autoria/db";
import { obtenerContenido } from "./aprobacion.ts";
import { cuentaDelPerfil, puedePublicarSola, tokenDe } from "./cuentas.ts";
import { ErrorPublicacion } from "./linkedin.ts";
import {
  devolverACola,
  marcarDesconocida,
  mensajesRecordatorio,
  pasarAManual,
  registrarPublicacionAutomatica,
  tomarVencidas,
  verificarAutorizacion,
} from "./publicaciones.ts";

/** Publica en una red. Lanza ErrorPublicacion (ambiguo o rechazado). */
export type Publicador = (entrada: {
  accessToken: string;
  autor: string;
  borrador: Borrador;
  /** Versión aprobada y su tenant (para servir las imágenes por URL firmada). */
  versionId: string;
  tenantId: string;
  /** Categoría del aporte: define el diseño de la imagen. */
  categoria: Categoria | null;
}) => Promise<{ externalId: string; url: string }>;

export type DepsPublicacion = {
  db: Db;
  /** Publicadores por canal disponibles (p. ej. solo linkedin en v0). */
  publicadores: Partial<Record<SocialAccount["canal"], Publicador>>;
  clave?: string;
  notificar: (texto: string) => Promise<void>;
  baseUrl: string;
  log?: (evento: string, datos: Record<string, unknown>) => void;
};

const NOMBRE = { linkedin: "LinkedIn", instagram: "Instagram" } as const;

/**
 * Procesa las publicaciones que llegaron a su hora. Por cada una: verifica la aprobación vigente;
 * si el perfil tiene cuenta con publicación automática, publica en la red; si no, avisa por
 * Telegram con el texto para publicar a mano. Nunca reenvía un post confirmado ni uno ambiguo.
 */
export async function procesarPublicaciones(deps: DepsPublicacion): Promise<void> {
  const { db, baseUrl } = deps;
  const log = deps.log ?? (() => {});
  const { vencidas, interrumpidas } = await tomarVencidas(db);

  for (const p of interrumpidas) {
    log("publicacion_desconocida", { publicacionId: p.id, motivo: "envio_interrumpido" });
    await deps
      .notificar(
        `No sé si se publicó en ${NOMBRE[p.canal]} (el envío se interrumpió). Fijate en la red y confirmalo acá: ${baseUrl}/contenidos/${p.contentId}`,
      )
      .catch(() => {});
  }

  for (const p of vencidas) await procesarUna(deps, p, log);
}

async function procesarUna(deps: DepsPublicacion, p: Publication, log: NonNullable<DepsPublicacion["log"]>) {
  const { db, baseUrl } = deps;
  const enlace = `${baseUrl}/contenidos/${p.contentId}`;

  if (!(await verificarAutorizacion(db, p))) {
    log("publicacion_cancelada", { publicacionId: p.id, motivo: "aprobacion_no_vigente" });
    await deps.notificar(`Cancelé una publicación programada: su aprobación ya no está vigente. ${enlace}`).catch(() => {});
    return;
  }
  const d = await obtenerContenido(db, p.tenantId, p.contentId);
  const version = d?.versiones.find((v) => v.id === p.versionId);
  if (!d || !version) {
    await pasarAManual(db, p, "Contenido o versión inexistente");
    return;
  }

  const cuenta = await cuentaDelPerfil(db, p.tenantId, p.profileId);
  const publicador = deps.publicadores[p.canal];
  if (puedePublicarSola(cuenta) && publicador && deps.clave) {
    try {
      const r = await publicador({ accessToken: tokenDe(cuenta, deps.clave), autor: cuenta.autor, borrador: version.borrador, versionId: p.versionId, tenantId: p.tenantId, categoria: d.aporte.categoria });
      await registrarPublicacionAutomatica(db, p, r);
      log("publicado", { publicacionId: p.id, canal: p.canal, externalId: r.externalId });
      await deps.notificar(`Publicado en ${NOMBRE[p.canal]}: «${d.aporte.titulo}»\n${r.url}`).catch(() => {});
      return;
    } catch (e) {
      const mensaje = e instanceof Error ? e.message : String(e);
      if (!(e instanceof ErrorPublicacion) || e.ambiguo) {
        await marcarDesconocida(db, p, mensaje.slice(0, 500));
        log("publicacion_desconocida", { publicacionId: p.id, error: mensaje });
        await deps
          .notificar(
            `No sé si se publicó «${d.aporte.titulo}» en ${NOMBRE[p.canal]} (${mensaje.slice(0, 200)}). No lo reintento solo para no duplicarlo: fijate en la red y confirmalo acá: ${enlace}`,
          )
          .catch(() => {});
        return;
      }
      // Rechazado por la red: seguro no salió. Pasa a publicación manual.
      log("publicacion_rechazada", { publicacionId: p.id, error: mensaje });
      await avisarManual(deps, p, d.aporte.titulo, version.borrador, `No pude publicarlo automáticamente: ${mensaje.slice(0, 200)}`);
      return;
    }
  }
  await avisarManual(deps, p, d.aporte.titulo, version.borrador);
}

async function avisarManual(deps: DepsPublicacion, p: Publication, titulo: string, borrador: Borrador, motivo?: string) {
  const [aviso, texto] = mensajesRecordatorio(p, titulo, borrador, deps.baseUrl);
  try {
    await deps.notificar(motivo ? `${motivo}\n\n${aviso}` : aviso);
    await deps.notificar(texto);
    await pasarAManual(deps.db, p, motivo);
    deps.log?.("recordatorio_enviado", { publicacionId: p.id, canal: p.canal });
  } catch (e) {
    // El aviso no salió: vuelve a la cola para reintentar en la próxima vuelta.
    await devolverACola(deps.db, p);
    deps.log?.("error_recordatorio", { publicacionId: p.id, error: e instanceof Error ? e.message : String(e) });
  }
}
