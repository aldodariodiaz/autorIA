import type { Content, KnowledgeItem } from "@autoria/db";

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
};

export const ETIQUETA_APORTE: Record<KnowledgeItem["estado"], string> = {
  RECEIVED: "En cola",
  PROCESSING: "Generando",
  READY: "Listo",
  QUARANTINED: "En cuarentena",
  FAILED: "Falló",
};
