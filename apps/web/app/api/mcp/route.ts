import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { manejarMcp } from "@/lib/mcp";
import { resolverTenantId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

function manejar(req: Request): Promise<Response> {
  const c = config();
  return manejarMcp(req, {
    db: db(),
    token: c.AUTORIA_API_TOKEN,
    tenantId: () => resolverTenantId(db(), c.AUTORIA_TENANT_SLUG),
  });
}

export { manejar as GET, manejar as POST, manejar as DELETE };
