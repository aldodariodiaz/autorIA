import type { ConfigInstagram } from "@autoria/core";
import { config } from "./config";

export const COOKIE_OAUTH_INSTAGRAM = "autoria_oauth_instagram";

/** Config de Instagram si está completa (app + clave de cifrado); si no, null. */
export function configInstagram(): (ConfigInstagram & { clave: string }) | null {
  const c = config();
  if (!c.META_APP_ID || !c.META_APP_SECRET || !c.META_INSTAGRAM_CONFIG_ID || !c.AUTORIA_CLAVE_CIFRADO) return null;
  return {
    appId: c.META_APP_ID,
    appSecret: c.META_APP_SECRET,
    configId: c.META_INSTAGRAM_CONFIG_ID,
    redirectUri: `${c.APP_BASE_URL.replace(/\/$/, "")}/api/oauth/instagram/callback`,
    clave: c.AUTORIA_CLAVE_CIFRADO,
  };
}
