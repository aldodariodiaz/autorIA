import { membresiaDeEmail } from "@autoria/db";
import { headers } from "next/headers";
import { CABECERA_JWT_ACCESS, clavesAccess, emailDeTokenAccess } from "./access";
import { redirect } from "next/navigation";
import { config } from "./config";
import { db } from "./db";
import { resolverTenantId } from "./tenant";

export const CABECERA_EMAIL_ACCESS = "cf-access-authenticated-user-email";

/**
 * Email de quien hace el pedido. Con CF_ACCESS_TEAM_DOMAIN y CF_ACCESS_AUD configurados, sale del token
 * firmado de Access (si no verifica, no hay email); sin configurar, de la cabecera que agrega Access.
 */
export async function emailDelPedido(): Promise<string | null> {
  const h = await headers();
  const { CF_ACCESS_TEAM_DOMAIN: equipo, CF_ACCESS_AUD: aud } = config();
  if (equipo && aud) {
    return emailDeTokenAccess(h.get(CABECERA_JWT_ACCESS), { claves: clavesAccess(equipo), equipo, aud: aud.split(",") });
  }
  return h.get(CABECERA_EMAIL_ACCESS);
}

/**
 * Tenant y actor de quien hace el pedido (ADR 0006). El email lo da Cloudflare Access y el tenant sale de
 * su membresía; sin membresía activa, a /sin-acceso. Solo en desarrollo, sin email, se usa el tenant de
 * AUTORIA_TENANT_SLUG.
 */
export async function sesion(): Promise<{ tenantId: string; actor: string }> {
  const email = await emailDelPedido();
  if (!email) {
    if (process.env.NODE_ENV === "production") redirect("/sin-acceso");
    return { tenantId: await resolverTenantId(db(), config().AUTORIA_TENANT_SLUG), actor: "local" };
  }
  const m = await membresiaDeEmail(db(), email);
  if (!m) redirect("/sin-acceso");
  return { tenantId: m.tenantId, actor: email };
}
