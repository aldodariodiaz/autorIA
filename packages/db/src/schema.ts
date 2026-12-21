import { CANALES, FUENTES, type Brief } from "@autoria/contracts";
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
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
    brandKit: jsonb("brand_kit").$type<Record<string, unknown>>().notNull().default({}),
    estado: estadoEntidad("estado").notNull().default("ACTIVE"),
    ...timestamps(),
  },
  (t) => [
    unique("editorial_profiles_tenant_nombre_uq").on(t.tenantId, t.nombre),
    // Destino de FKs compuestas (tenant_id, id): impide referencias cruzadas entre tenants.
    unique("editorial_profiles_tenant_id_uq").on(t.tenantId, t.id),
  ],
);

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
    resumenSanitizado: text("resumen_sanitizado"),
    categoria: text("categoria"),
    sensibilidad: sensibilidad("sensibilidad"),
    estado: estadoConocimiento("estado").notNull().default("RECEIVED"),
    recibidoEn: timestamp("recibido_en", { withTimezone: true }).notNull().defaultNow(),
    ...timestamps(),
  },
  (t) => [
    unique("knowledge_items_tenant_hash_uq").on(t.tenantId, t.briefHash),
    unique("knowledge_items_tenant_id_uq").on(t.tenantId, t.id),
    index("knowledge_items_tenant_recibido_idx").on(t.tenantId, t.recibidoEn.desc()),
  ],
);

export type Tenant = typeof tenants.$inferSelect;
export type User = typeof users.$inferSelect;
export type EditorialProfile = typeof editorialProfiles.$inferSelect;
export type KnowledgeItem = typeof knowledgeItems.$inferSelect;
