import { guardarCuenta, intercambiarCodigoLinkedIn, usuarioLinkedIn } from "@autoria/core";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { config } from "@/lib/config";
import { COOKIE_OAUTH, configLinkedIn } from "@/lib/linkedin";
import { sesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";

const iguales = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Vuelta de LinkedIn: valida state, cambia el código por token y guarda la cuenta (token cifrado). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const volver = (q: Record<string, string>) => {
    const r = NextResponse.redirect(new URL(`/conexiones?${new URLSearchParams(q)}`, config().APP_BASE_URL), 303);
    r.cookies.delete({ name: COOKIE_OAUTH, path: "/api/oauth/linkedin" });
    return r;
  };
  const cfg = configLinkedIn();
  if (!cfg) return volver({ error: "LinkedIn no está configurado en el servidor" });
  if (url.searchParams.get("error")) {
    return volver({ error: `LinkedIn: ${url.searchParams.get("error_description") ?? url.searchParams.get("error")}` });
  }

  const cookie = req.headers.get("cookie")?.match(new RegExp(`${COOKIE_OAUTH}=([^;]+)`))?.[1] ?? "";
  const [stateGuardado, perfilId] = decodeURIComponent(cookie).split(".");
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  if (!stateGuardado || !perfilId || !code || !iguales(state, stateGuardado)) {
    return volver({ error: "La conexión expiró o no es válida; probá de nuevo" });
  }

  try {
    const { tenantId } = await sesion();
    const token = await intercambiarCodigoLinkedIn(cfg, code);
    const usuario = await usuarioLinkedIn(token.accessToken);
    await guardarCuenta(
      db(),
      tenantId,
      { profileId: perfilId, canal: "linkedin", ...usuario, accessToken: token.accessToken, expiraEn: token.expiraEn, scopes: token.scopes },
      cfg.clave,
    );
    return volver({ ok: `LinkedIn conectado como ${usuario.nombre}` });
  } catch (e) {
    return volver({ error: e instanceof Error ? e.message.slice(0, 200) : "Error al conectar LinkedIn" });
  }
}
