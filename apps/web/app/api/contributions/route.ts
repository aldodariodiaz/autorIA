import { config } from "@/lib/config";
import { recibirAporte } from "@/lib/contributions";
import { db } from "@/lib/db";
import { resolverTenantId } from "@/lib/tenant";

export async function POST(req: Request): Promise<Response> {
  const c = config();
  return recibirAporte(req, {
    db: db(),
    token: c.AUTORIA_API_TOKEN,
    tenantId: () => resolverTenantId(db(), c.AUTORIA_TENANT_SLUG),
  });
}
