CREATE TYPE "public"."canal" AS ENUM('linkedin', 'instagram');--> statement-breakpoint
CREATE TYPE "public"."estado_conocimiento" AS ENUM('RECEIVED', 'PROCESSING', 'READY', 'QUARANTINED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."estado_entidad" AS ENUM('ACTIVE', 'DISABLED');--> statement-breakpoint
CREATE TYPE "public"."fuente_aporte" AS ENUM('telegram', 'claude-code', 'claude', 'chatgpt', 'orca', 'panel', 'otro');--> statement-breakpoint
CREATE TYPE "public"."rol_membresia" AS ENUM('OWNER', 'EDITOR', 'VIEWER');--> statement-breakpoint
CREATE TYPE "public"."sensibilidad" AS ENUM('PUBLIC_SAFE', 'NEEDS_REVIEW', 'PRIVATE');--> statement-breakpoint
CREATE TABLE "editorial_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"canal" "canal" NOT NULL,
	"voz" text NOT NULL,
	"audiencia" text NOT NULL,
	"objetivos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"restricciones" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"posts_por_semana" integer NOT NULL,
	"zona_horaria" text DEFAULT 'America/Argentina/Mendoza' NOT NULL,
	"brand_kit" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"estado" "estado_entidad" DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "editorial_profiles_tenant_nombre_uq" UNIQUE("tenant_id","nombre"),
	CONSTRAINT "editorial_profiles_tenant_id_uq" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "knowledge_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"fuente" "fuente_aporte" NOT NULL,
	"titulo" text NOT NULL,
	"brief" jsonb NOT NULL,
	"brief_hash" text NOT NULL,
	"texto_original" text,
	"resumen_sanitizado" text,
	"categoria" text,
	"sensibilidad" "sensibilidad",
	"estado" "estado_conocimiento" DEFAULT 'RECEIVED' NOT NULL,
	"recibido_en" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_items_tenant_hash_uq" UNIQUE("tenant_id","brief_hash"),
	CONSTRAINT "knowledge_items_tenant_id_uq" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"rol" "rol_membresia" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_tenant_id_user_id_pk" PRIMARY KEY("tenant_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "tenants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"nombre" text NOT NULL,
	"estado" "estado_entidad" DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenants_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"nombre" text,
	"estado" "estado_entidad" DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "editorial_profiles" ADD CONSTRAINT "editorial_profiles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_items" ADD CONSTRAINT "knowledge_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "knowledge_items_tenant_recibido_idx" ON "knowledge_items" USING btree ("tenant_id","recibido_en" DESC NULLS LAST);