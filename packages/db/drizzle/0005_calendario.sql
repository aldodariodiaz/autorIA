CREATE TYPE "public"."estado_publicacion" AS ENUM('SCHEDULED', 'REMINDED', 'PUBLISHED', 'CANCELLED');--> statement-breakpoint
ALTER TYPE "public"."estado_contenido" ADD VALUE 'PUBLISHED';--> statement-breakpoint
CREATE TABLE "publications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"content_id" uuid NOT NULL,
	"approval_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"hash" text NOT NULL,
	"profile_id" uuid NOT NULL,
	"canal" "canal" NOT NULL,
	"programada_para" timestamp with time zone NOT NULL,
	"estado" "estado_publicacion" DEFAULT 'SCHEDULED' NOT NULL,
	"recordada_en" timestamp with time zone,
	"publicada_en" timestamp with time zone,
	"url" text,
	"actor" text,
	"motivo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "publications_approval_uq" UNIQUE("approval_id")
);
--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "programada_para" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "editorial_profiles" ADD COLUMN "horarios" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_content_fk" FOREIGN KEY ("tenant_id","content_id") REFERENCES "public"."contents"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_profile_fk" FOREIGN KEY ("tenant_id","profile_id") REFERENCES "public"."editorial_profiles"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_approval_fk" FOREIGN KEY ("approval_id") REFERENCES "public"."approvals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "publications_activa_uq" ON "publications" USING btree ("tenant_id","content_id") WHERE estado IN ('SCHEDULED', 'REMINDED');--> statement-breakpoint
CREATE INDEX "publications_pendientes_idx" ON "publications" USING btree ("estado","programada_para");--> statement-breakpoint
UPDATE "editorial_profiles" SET "horarios" = '[{"dia":2,"hora":"09:00"},{"dia":4,"hora":"09:00"}]'::jsonb WHERE "canal" = 'linkedin' AND "horarios" = '[]'::jsonb;--> statement-breakpoint
UPDATE "editorial_profiles" SET "horarios" = '[{"dia":1,"hora":"19:00"},{"dia":3,"hora":"19:00"},{"dia":5,"hora":"19:00"}]'::jsonb WHERE "canal" = 'instagram' AND "horarios" = '[]'::jsonb;
