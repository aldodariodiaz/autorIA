import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Verifica `Authorization: Bearer <token>` en tiempo constante. */
export function tokenValido(authorization: string | null, esperado: string): boolean {
  const m = authorization?.match(/^Bearer\s+(.+)$/i);
  if (!m?.[1]) return false;
  return timingSafeEqual(digest(m[1].trim()), digest(esperado));
}
