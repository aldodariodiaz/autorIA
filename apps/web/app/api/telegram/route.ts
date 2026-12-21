import { crearClienteTelegram } from "@autoria/core";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { recibirTelegram } from "@/lib/telegram";
import { resolverTenantId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const c = config();
  if (!c.TELEGRAM_BOT_TOKEN || !c.TELEGRAM_WEBHOOK_SECRET) return new Response(null, { status: 404 });
  return recibirTelegram(req, {
    secreto: c.TELEGRAM_WEBHOOK_SECRET,
    deps: {
      db: db(),
      tenantId: () => resolverTenantId(db(), c.AUTORIA_TENANT_SLUG),
      usuariosPermitidos: c.TELEGRAM_ALLOWED_USER_IDS,
      telegram: crearClienteTelegram(c.TELEGRAM_BOT_TOKEN),
    },
    log: (e) => console.error(JSON.stringify({ evento: "error_telegram", error: e instanceof Error ? e.message : String(e) })),
  });
}
