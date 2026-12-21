import { urlAutorizacionInstagram } from "@autoria/core";
import { editorialProfiles } from "@autoria/db";
import { and, eq } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { config } from "@/lib/config";
import { COOKIE_OAUTH_INSTAGRAM, configInstagram } from "@/lib/instagram";
import { sesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";

/** Inicia la conexión OAuth con Instagram para un perfil (ruta protegida por Cloudflare Access). */
export async function GET(req: Request) {
  const cfg = configInstagram();
  const volver = (q: string) => NextResponse.redirect(new URL(`/conexiones?${q}`, config().APP_BASE_URL), 303);
  if (!cfg) return volver("error=Instagram+no+está+configurado+en+el+servidor");
  const { tenantId } = await sesion();
  const perfilId = new URL(req.url).searchParams.get("perfil") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(perfilId)) return volver("error=Perfil+inválido");
  const [perfil] = await db()
    .select({ id: editorialProfiles.id })
    .from(editorialProfiles)
    .where(and(eq(editorialProfiles.tenantId, tenantId), eq(editorialProfiles.id, perfilId), eq(editorialProfiles.canal, "instagram")));
  if (!perfil) return volver("error=Perfil+inexistente");

  const state = randomBytes(24).toString("base64url");
  const r = NextResponse.redirect(urlAutorizacionInstagram(cfg, state), 303);
  r.cookies.set(COOKIE_OAUTH_INSTAGRAM, `${state}.${perfil.id}`, {
    httpOnly: true,
    secure: cfg.redirectUri.startsWith("https://"),
    sameSite: "lax",
    path: "/api/oauth/instagram",
    maxAge: 600,
  });
  return r;
}
