import { membresiaDeEmail } from "@autoria/db";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { config } from "./config";
import { db } from "./db";
import { resolverTenantId } from "./tenant";

export const CABECERA_EMAIL_ACCESS = "cf-access-authenticated-user-email";

/**
 * Tenant y actor de quien hace el pedido (ADR 0006). El email lo informa Cloudflare Access y el tenant
 * sale de su membresía; sin membresía activa, a /sin-acceso. Solo en desarrollo, sin cabecera de Access,
 * se usa el tenant de AUTORIA_TENANT_SLUG.
 */
export async function sesion(): Promise<{ tenantId: string; actor: string }> {
  const email = (await headers()).get(CABECERA_EMAIL_ACCESS);
  if (!email) {
    if (process.env.NODE_ENV === "production") redirect("/sin-acceso");
    return { tenantId: await resolverTenantId(db(), config().AUTORIA_TENANT_SLUG), actor: "local" };
  }
  const m = await membresiaDeEmail(db(), email);
  if (!m) redirect("/sin-acceso");
  return { tenantId: m.tenantId, actor: email };
}
