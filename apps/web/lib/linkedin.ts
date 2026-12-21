import type { ConfigLinkedIn } from "@autoria/core";
import { config } from "./config";

export const COOKIE_OAUTH = "autoria_oauth_linkedin";

/** Config de LinkedIn si está completa (app + clave de cifrado); si no, null. */
export function configLinkedIn(): (ConfigLinkedIn & { clave: string }) | null {
  const c = config();
  if (!c.LINKEDIN_CLIENT_ID || !c.LINKEDIN_CLIENT_SECRET || !c.AUTORIA_CLAVE_CIFRADO) return null;
  return {
    clientId: c.LINKEDIN_CLIENT_ID,
    clientSecret: c.LINKEDIN_CLIENT_SECRET,
    redirectUri: `${c.APP_BASE_URL.replace(/\/$/, "")}/api/oauth/linkedin/callback`,
    clave: c.AUTORIA_CLAVE_CIFRADO,
  };
}
