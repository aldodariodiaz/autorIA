import { CANALES, FORMATOS, FUENTES, type Borrador, type Brief, type Categoria } from "@autoria/contracts";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const estadoEntidad = pgEnum("estado_entidad", ["ACTIVE", "DISABLED"]);
export const rolMembresia = pgEnum("rol_membresia", ["OWNER", "EDITOR", "VIEWER"]);
export const canal = pgEnum("canal", CANALES);
export const fuenteAporte = pgEnum("fuente_aporte", FUENTES);
export const estadoConocimiento = pgEnum("estado_conocimiento", [
  "RECEIVED",
  "PROCESSING",
  "READY",
  "QUARANTINED",
  "FAILED",
]);
export const sensibilidad = pgEnum("sensibilidad", ["PUBLIC_SAFE", "NEEDS_REVIEW", "PRIVATE"]);

export const tenants = pgTable("tenants", {
  id: id(),
  slug: text("slug").notNull().unique(),
  nombre: text("nombre").notNull(),
  estado: estadoEntidad("estado").notNull().default("ACTIVE"),
  ...timestamps(),
});

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  nombre: text("nombre"),
  estado: estadoEntidad("estado").notNull().default("ACTIVE"),
  ...timestamps(),
});

export const memberships = pgTable(
  "memberships",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rol: rolMembresia("rol").notNull(),
    ...timestamps(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.userId] })],
);

/** Hueco semanal de publicación en la zona horaria del perfil. dia: 0 = domingo … 6 = sábado. */
export type Horario = { dia: number; hora: string };

export const editorialProfiles = pgTable(
  "editorial_profiles",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    nombre: text("nombre").notNull(),
    canal: canal("canal").notNull(),
    voz: text("voz").notNull(),
    audiencia: text("audiencia").notNull(),
    objetivos: jsonb("objetivos").$type<string[]>().notNull().default([]),
    restricciones: jsonb("restricciones").$type<string[]>().notNull().default([]),
    postsPorSemana: integer("posts_por_semana").notNull(),
    zonaHoraria: text("zona_horaria").notNull().default("America/Argentina/Mendoza"),
    horarios: jsonb("horarios").$type<Horario[]>().notNull().default([]),
    brandKit: jsonb("brand_kit").$type<{ identidadVisual?: string }>().notNull().default({}),
    estado: estadoEntidad("estado").notNull().default("ACTIVE"),
    ...timestamps(),
  },
  (t) => [
    unique("editorial_profiles_tenant_nombre_uq").on(t.tenantId, t.nombre),
    // Destino de FKs compuestas (tenant_id, id): impide referencias cruzadas entre tenants.
    unique("editorial_profiles_tenant_id_uq").on(t.tenantId, t.id),
  ],
);

export type OrigenAporte = { canal: "telegram"; chatId: number; messageId: number };

export const knowledgeItems = pgTable(
  "knowledge_items",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    fuente: fuenteAporte("fuente").notNull(),
    titulo: text("titulo").notNull(),
    /** Brief original: PRIVADO. Nunca se publica ni sale a proveedores sin sanitizar. */
    brief: jsonb("brief").$type<Brief>().notNull(),
    briefHash: text("brief_hash").notNull(),
    /** Texto libre original (p. ej. mensaje de Telegram), PRIVADO. */
    textoOriginal: text("texto_original"),
    /** Texto libre que todavía debe convertirse en brief completo (extractor IA). */
    requiereExtraccion: boolean("requiere_extraccion").notNull().default(false),
    /** Canal por el que llegó, para notificar el resultado (p. ej. chat de Telegram). */
    origen: jsonb("origen").$type<OrigenAporte>(),
    resumenSanitizado: text("resumen_sanitizado"),
    categoria: text("categoria").$type<Categoria>(),
    sensibilidad: sensibilidad("sensibilidad"),
    estado: estadoConocimiento("estado").notNull().default("RECEIVED"),
    intentos: integer("intentos").notNull().default(0),
    /** El worker no lo toma antes de esta fecha (espera exponencial entre reintentos). */
    disponibleDesde: timestamp("disponible_desde", { withTimezone: true }).notNull().defaultNow(),
    ultimoError: text("ultimo_error"),
    recibidoEn: timestamp("recibido_en", { withTimezone: true }).notNull().defaultNow(),
    ...timestamps(),
  },
  (t) => [
    unique("knowledge_items_tenant_hash_uq").on(t.tenantId, t.briefHash),
    unique("knowledge_items_tenant_id_uq").on(t.tenantId, t.id),
    index("knowledge_items_tenant_recibido_idx").on(t.tenantId, t.recibidoEn.desc()),
  ],
);

export const formato = pgEnum("formato", FORMATOS);
export const estadoContenido = pgEnum("estado_contenido", [
  "DRAFT",
  "GENERATING",
  "REVIEWING",
  "PENDING_APPROVAL",
  "APPROVED",
  "CHANGES_REQUESTED",
  "REJECTED",
  "PUBLISHED",
]);
export const autorVersion = pgEnum("autor_version", ["IA", "HUMANO"]);

export const contents = pgTable(
  "contents",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull(),
    knowledgeItemId: uuid("knowledge_item_id").notNull(),
    profileId: uuid("profile_id").notNull(),
    canal: canal("canal").notNull(),
    formato: formato("formato").notNull(),
    estado: estadoContenido("estado").notNull().default("DRAFT"),
    ...timestamps(),
  },
  (t) => [
    // FKs compuestas: un contenido solo referencia aporte y perfil de su mismo tenant.
    foreignKey({
      columns: [t.tenantId, t.knowledgeItemId],
      foreignColumns: [knowledgeItems.tenantId, knowledgeItems.id],
      name: "contents_knowledge_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.tenantId, t.profileId],
      foreignColumns: [editorialProfiles.tenantId, editorialProfiles.id],
      name: "contents_profile_fk",
    }),
    foreignKey({ columns: [t.tenantId], foreignColumns: [tenants.id], name: "contents_tenant_fk" }).onDelete(
      "cascade",
    ),
    unique("contents_tenant_id_uq").on(t.tenantId, t.id),
    // v0: un contenido por aporte y perfil (idempotencia de la generación).
    unique("contents_aporte_perfil_uq").on(t.tenantId, t.knowledgeItemId, t.profileId),
    index("contents_tenant_estado_idx").on(t.tenantId, t.estado),
  ],
);

export type RevisionVersion = {
  bloqueantes: string[];
  advertencias: string[];
};

/** Versiones INMUTABLES: un trigger en la base impide UPDATE (ver migración 0001). */
export const contentVersions = pgTable(
  "content_versions",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull(),
    contentId: uuid("content_id").notNull(),
    numero: integer("numero").notNull(),
    borrador: jsonb("borrador").$type<Borrador>().notNull(),
    hash: text("hash").notNull(),
    revision: jsonb("revision").$type<RevisionVersion>().notNull(),
    autor: autorVersion("autor").notNull(),
    modelo: text("modelo"),
    promptVersion: text("prompt_version"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.contentId],
      foreignColumns: [contents.tenantId, contents.id],
      name: "content_versions_content_fk",
    }).onDelete("cascade"),
    unique("content_versions_numero_uq").on(t.contentId, t.numero),
    unique("content_versions_tenant_id_uq").on(t.tenantId, t.id),
  ],
);

export const decisionAprobacion = pgEnum("decision_aprobacion", ["APPROVED", "REJECTED"]);

/**
 * Decisión humana sobre una versión concreta. La aprobación autoriza SOLO esa versión (hash),
 * ese canal y ese perfil; una versión posterior requiere una aprobación nueva.
 */
export const approvals = pgTable(
  "approvals",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull(),
    contentId: uuid("content_id").notNull(),
    versionId: uuid("version_id").notNull(),
    hash: text("hash").notNull(),
    profileId: uuid("profile_id").notNull(),
    canal: canal("canal").notNull(),
    decision: decisionAprobacion("decision").notNull(),
    actor: text("actor").notNull(),
    nota: text("nota"),
    /** Ventana autorizada: la aprobación vale para publicar en esta fecha (cambiarla exige aprobar de nuevo). */
    programadaPara: timestamp("programada_para", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.contentId],
      foreignColumns: [contents.tenantId, contents.id],
      name: "approvals_content_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.tenantId, t.versionId],
      foreignColumns: [contentVersions.tenantId, contentVersions.id],
      name: "approvals_version_fk",
    }).onDelete("cascade"),
    index("approvals_content_idx").on(t.tenantId, t.contentId, t.createdAt.desc()),
  ],
);

/**
 * SCHEDULED: espera su hora. PUBLISHING: el worker la está enviando a la red. REMINDED: aviso manual
 * enviado (sin cuenta conectada o la red la rechazó). UNKNOWN: timeout ambiguo, NO se reintenta sola
 * (se reconcilia a mano). PUBLISHED / CANCELLED: finales.
 */
export const estadoPublicacion = pgEnum("estado_publicacion", [
  "SCHEDULED",
  "REMINDED",
  "PUBLISHED",
  "CANCELLED",
  "PUBLISHING",
  "UNKNOWN",
]);

/**
 * Publicación programada de una versión aprobada. Nace con la aprobación (misma ventana) y se
 * cancela si la aprobación deja de estar vigente. v0: publicación manual asistida.
 */
export const publications = pgTable(
  "publications",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull(),
    contentId: uuid("content_id").notNull(),
    approvalId: uuid("approval_id").notNull(),
    versionId: uuid("version_id").notNull(),
    hash: text("hash").notNull(),
    profileId: uuid("profile_id").notNull(),
    canal: canal("canal").notNull(),
    programadaPara: timestamp("programada_para", { withTimezone: true }).notNull(),
    estado: estadoPublicacion("estado").notNull().default("SCHEDULED"),
    recordadaEn: timestamp("recordada_en", { withTimezone: true }),
    publicadaEn: timestamp("publicada_en", { withTimezone: true }),
    url: text("url"),
    /** Id del post en la red (p. ej. urn:li:share:...). */
    externalId: text("external_id"),
    actor: text("actor"),
    motivo: text("motivo"),
    ...timestamps(),
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.contentId],
      foreignColumns: [contents.tenantId, contents.id],
      name: "publications_content_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.tenantId, t.profileId],
      foreignColumns: [editorialProfiles.tenantId, editorialProfiles.id],
      name: "publications_profile_fk",
    }),
    foreignKey({ columns: [t.approvalId], foreignColumns: [approvals.id], name: "publications_approval_fk" }).onDelete(
      "cascade",
    ),
    unique("publications_approval_uq").on(t.approvalId),
    // Una sola publicación activa por contenido.
    uniqueIndex("publications_activa_uq")
      .on(t.tenantId, t.contentId)
      // Activa = no final. Se escribe con NOT IN porque Postgres no deja usar valores de enum recién
      // agregados en la misma transacción de migración.
      .where(sql`estado NOT IN ('PUBLISHED', 'CANCELLED')`),
    index("publications_pendientes_idx").on(t.estado, t.programadaPara),
  ],
);

/** Cuenta de red social conectada a un perfil (OAuth). El token se guarda CIFRADO (AES-256-GCM). */
export const socialAccounts = pgTable(
  "social_accounts",
  {
    id: id(),
    tenantId: uuid("tenant_id").notNull(),
    profileId: uuid("profile_id").notNull(),
    canal: canal("canal").notNull(),
    /** Autor en la red (LinkedIn: urn:li:person:...). */
    autor: text("autor").notNull(),
    nombre: text("nombre").notNull(),
    tokenCifrado: text("token_cifrado").notNull(),
    expiraEn: timestamp("expira_en", { withTimezone: true }).notNull(),
    scopes: text("scopes").notNull().default(""),
    /** La publicación automática requiere activarla explícitamente; si no, aviso manual. */
    publicacionAutomatica: boolean("publicacion_automatica").notNull().default(false),
    avisoVencimientoEn: timestamp("aviso_vencimiento_en", { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.profileId],
      foreignColumns: [editorialProfiles.tenantId, editorialProfiles.id],
      name: "social_accounts_profile_fk",
    }).onDelete("cascade"),
    unique("social_accounts_perfil_uq").on(t.tenantId, t.profileId),
  ],
);

export type SocialAccount = typeof socialAccounts.$inferSelect;
export type Approval = typeof approvals.$inferSelect;
export type Publication = typeof publications.$inferSelect;
export type Tenant = typeof tenants.$inferSelect;
export type Content = typeof contents.$inferSelect;
export type ContentVersion = typeof contentVersions.$inferSelect;
export type User = typeof users.$inferSelect;
export type EditorialProfile = typeof editorialProfiles.$inferSelect;
export type KnowledgeItem = typeof knowledgeItems.$inferSelect;

export const operacionIa = pgEnum("operacion_ia", ["redactar", "extraer", "disenar"]);

/**
 * Consumo de IA por llamada (ADR 0006): para medir el costo por tenant. Aporte y contenido van sin FK
 * a propósito: el registro de consumo sobrevive aunque se borre lo que lo originó.
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    knowledgeItemId: uuid("knowledge_item_id"),
    contentId: uuid("content_id"),
    operacion: operacionIa("operacion").notNull(),
    modelo: text("modelo").notNull(),
    tokensEntrada: integer("tokens_entrada").notNull(),
    tokensSalida: integer("tokens_salida").notNull(),
    tokensCacheLectura: integer("tokens_cache_lectura").notNull().default(0),
    tokensCacheEscritura: integer("tokens_cache_escritura").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ai_usage_tenant_fecha_idx").on(t.tenantId, t.createdAt)],
);

export type AiUsage = typeof aiUsage.$inferSelect;

/** Chats de Telegram vinculados a un tenant (ADR 0006: un solo bot para todos). Un chat, un tenant. */
export const telegramChats = pgTable(
  "telegram_chats",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    chatId: bigint("chat_id", { mode: "number" }).notNull(),
    nombre: text("nombre").notNull().default(""),
    ...timestamps(),
  },
  (t) => [uniqueIndex("telegram_chats_chat_uq").on(t.chatId), index("telegram_chats_tenant_idx").on(t.tenantId)],
);

/** Códigos de vinculación de un solo uso (se guarda solo su hash). */
export const telegramCodigos = pgTable("telegram_codigos", {
  hash: text("hash").primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  expiraEn: timestamp("expira_en", { withTimezone: true }).notNull(),
  usadoEn: timestamp("usado_en", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type TelegramChat = typeof telegramChats.$inferSelect;
