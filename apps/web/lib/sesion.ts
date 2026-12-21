import { headers } from "next/headers";
import { config } from "./config";
import { db } from "./db";
import { resolverTenantId } from "./tenant";

/** v0: tenant único; el actor sale de Cloudflare Access (en local, "local"). */
export async function sesion(): Promise<{ tenantId: string; actor: string }> {
  const h = await headers();
  const actor = h.get("cf-access-authenticated-user-email") ?? "local";
  return { tenantId: await resolverTenantId(db(), config().AUTORIA_TENANT_SLUG), actor };
}
