import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export const CABECERA_JWT_ACCESS = "cf-access-jwt-assertion";

/**
 * Verifica el token de Cloudflare Access (firma RS256 con las claves del equipo, emisor, audiencia y
 * vencimiento) y devuelve el email que contiene. null si falta, es inválido o no trae email.
 */
export async function emailDeTokenAccess(
  token: string | null,
  opciones: { claves: JWTVerifyGetKey; equipo: string; aud: string[] },
): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, opciones.claves, {
      issuer: `https://${opciones.equipo}`,
      audience: opciones.aud,
      algorithms: ["RS256"],
    });
    return typeof payload.email === "string" && payload.email ? payload.email : null;
  } catch {
    return null;
  }
}

const juegos = new Map<string, JWTVerifyGetKey>();

/** Claves públicas del equipo de Access (jose las cachea y las renueva solo si aparece un kid nuevo). */
export function clavesAccess(equipo: string): JWTVerifyGetKey {
  let j = juegos.get(equipo);
  if (!j) {
    j = createRemoteJWKSet(new URL(`https://${equipo}/cdn-cgi/access/certs`));
    juegos.set(equipo, j);
  }
  return j;
}
