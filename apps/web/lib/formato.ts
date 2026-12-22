import type { Content, KnowledgeItem, Publication } from "@autoria/db";

export const fecha = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Argentina/Mendoza",
});

export const ETIQUETA_ESTADO: Record<Content["estado"], string> = {
  DRAFT: "Borrador",
  GENERATING: "Generando",
  REVIEWING: "En revisión",
  PENDING_APPROVAL: "Pendiente de aprobación",
  APPROVED: "Aprobado",
  CHANGES_REQUESTED: "Requiere cambios",
  REJECTED: "Rechazado",
  PUBLISHED: "Publicado",
};

export const ETIQUETA_PUBLICACION: Record<Publication["estado"], string> = {
  SCHEDULED: "Programada",
  REMINDED: "Avisada, falta publicar",
  PUBLISHED: "Publicada",
  CANCELLED: "Cancelada",
  PUBLISHING: "Publicándose",
  UNKNOWN: "No se sabe si salió",
};

export const nombreCanal = (c: Content["canal"]) => (c === "linkedin" ? "LinkedIn" : "Instagram");

/** Fecha legible en la zona del perfil, p. ej. "mar 23/12 09:00". */
export const fechaEn = (d: Date, zona: string) =>
  new Intl.DateTimeFormat("es-AR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: zona,
  }).format(d);

export const ETIQUETA_APORTE: Record<KnowledgeItem["estado"], string> = {
  RECEIVED: "En cola",
  PROCESSING: "Generando",
  READY: "Listo",
  QUARANTINED: "En cuarentena",
  FAILED: "Falló",
};

/** Clave de día (AAAA-MM-DD) en la zona dada, para agrupar la agenda. */
export const diaEn = (d: Date, zona: string) =>
  new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zona }).format(d);

/** Hora "09:00" en la zona dada. */
export const horaEn = (d: Date, zona: string) =>
  new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zona }).format(d);

/** Partes para el encabezado de un día: número, día de semana y mes. */
export const partesDia = (d: Date, zona: string) => {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-AR", { ...o, timeZone: zona }).format(d);
  return { numero: f({ day: "numeric" }), semana: f({ weekday: "long" }), mes: f({ month: "long" }) };
};
