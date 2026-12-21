ALTER TYPE "public"."estado_publicacion" ADD VALUE 'PUBLISHING';--> statement-breakpoint
ALTER TYPE "public"."estado_publicacion" ADD VALUE 'UNKNOWN';--> statement-breakpoint
CREATE TABLE "social_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"canal" "canal" NOT NULL,
	"autor" text NOT NULL,
	"nombre" text NOT NULL,
	"token_cifrado" text NOT NULL,
	"expira_en" timestamp with time zone NOT NULL,
	"scopes" text DEFAULT '' NOT NULL,
	"publicacion_automatica" boolean DEFAULT false NOT NULL,
	"aviso_vencimiento_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_accounts_perfil_uq" UNIQUE("tenant_id","profile_id")
);
--> statement-breakpoint
DROP INDEX "publications_activa_uq";--> statement-breakpoint
ALTER TABLE "publications" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "social_accounts" ADD CONSTRAINT "social_accounts_profile_fk" FOREIGN KEY ("tenant_id","profile_id") REFERENCES "public"."editorial_profiles"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "publications_activa_uq" ON "publications" USING btree ("tenant_id","content_id") WHERE estado NOT IN ('PUBLISHED', 'CANCELLED');