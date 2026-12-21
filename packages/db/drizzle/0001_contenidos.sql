CREATE TYPE "public"."autor_version" AS ENUM('IA', 'HUMANO');--> statement-breakpoint
CREATE TYPE "public"."estado_contenido" AS ENUM('DRAFT', 'GENERATING', 'REVIEWING', 'PENDING_APPROVAL', 'APPROVED', 'CHANGES_REQUESTED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."formato" AS ENUM('TEXT', 'TEXT_IMAGE', 'CAROUSEL');--> statement-breakpoint
CREATE TABLE "content_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"content_id" uuid NOT NULL,
	"numero" integer NOT NULL,
	"borrador" jsonb NOT NULL,
	"hash" text NOT NULL,
	"revision" jsonb NOT NULL,
	"autor" "autor_version" NOT NULL,
	"modelo" text,
	"prompt_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_versions_numero_uq" UNIQUE("content_id","numero"),
	CONSTRAINT "content_versions_tenant_id_uq" UNIQUE("tenant_id","id")
);
--> statement-breakpoint
CREATE TABLE "contents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"knowledge_item_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"canal" "canal" NOT NULL,
	"formato" "formato" NOT NULL,
	"estado" "estado_contenido" DEFAULT 'DRAFT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contents_tenant_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "contents_aporte_perfil_uq" UNIQUE("tenant_id","knowledge_item_id","profile_id")
);
--> statement-breakpoint
ALTER TABLE "knowledge_items" ADD COLUMN "intentos" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "knowledge_items" ADD COLUMN "ultimo_error" text;--> statement-breakpoint
ALTER TABLE "content_versions" ADD CONSTRAINT "content_versions_content_fk" FOREIGN KEY ("tenant_id","content_id") REFERENCES "public"."contents"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contents" ADD CONSTRAINT "contents_knowledge_fk" FOREIGN KEY ("tenant_id","knowledge_item_id") REFERENCES "public"."knowledge_items"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contents" ADD CONSTRAINT "contents_profile_fk" FOREIGN KEY ("tenant_id","profile_id") REFERENCES "public"."editorial_profiles"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contents" ADD CONSTRAINT "contents_tenant_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contents_tenant_estado_idx" ON "contents" USING btree ("tenant_id","estado");--> statement-breakpoint
-- Invariante: las versiones de contenido son inmutables (la aprobación se liga a su hash).
CREATE FUNCTION content_versions_inmutables() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'content_versions es inmutable: creá una nueva versión';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER content_versions_no_update BEFORE UPDATE ON content_versions
  FOR EACH ROW EXECUTE FUNCTION content_versions_inmutables();
