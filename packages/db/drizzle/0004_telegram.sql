ALTER TABLE "knowledge_items" ADD COLUMN "requiere_extraccion" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "knowledge_items" ADD COLUMN "origen" jsonb;