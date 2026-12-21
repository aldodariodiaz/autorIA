import type { Borrador } from "@autoria/contracts";

// Cliente mínimo de LinkedIn (OAuth 3-legged + Posts API) para publicar en el perfil personal.
// Producto "Share on LinkedIn" (w_member_social) + "Sign In with LinkedIn using OpenID Connect".

export const SCOPES_LINKEDIN = ["openid", "profile", "w_member_social"];
const OAUTH = "https://www.linkedin.com/oauth/v2";
const API = "https://api.linkedin.com";

/**
 * Error al publicar. `ambiguo`: no sabemos si el post se creó (timeout, 5xx): NO reintentar
 * automáticamente. Si no es ambiguo, la red lo rechazó y seguro no se publicó.
 */
export class ErrorPublicacion extends Error {
  readonly ambiguo: boolean;
  constructor(mensaje: string, ambiguo: boolean) {
    super(mensaje);
    this.name = "ErrorPublicacion";
    this.ambiguo = ambiguo;
  }
}

export type ConfigLinkedIn = { clientId: string; clientSecret: string; redirectUri: string; version?: string };

export function urlAutorizacionLinkedIn(c: ConfigLinkedIn, state: string): string {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: c.clientId,
    redirect_uri: c.redirectUri,
    state,
    scope: SCOPES_LINKEDIN.join(" "),
  });
  return `${OAUTH}/authorization?${q}`;
}

export type TokenLinkedIn = { accessToken: string; expiraEn: Date; scopes: string };

export async function intercambiarCodigoLinkedIn(
  c: ConfigLinkedIn,
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TokenLinkedIn> {
  const r = await fetchImpl(`${OAUTH}/accessToken`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: c.redirectUri,
      client_id: c.clientId,
      client_secret: c.clientSecret,
    }),
  });
  const j = (await r.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    error_description?: string;
  };
  if (!r.ok || !j.access_token) throw new Error(`LinkedIn rechazó el código: ${j.error_description ?? r.status}`);
  return {
    accessToken: j.access_token,
    expiraEn: new Date(Date.now() + (j.expires_in ?? 0) * 1000),
    scopes: j.scope ?? "",
  };
}

export async function usuarioLinkedIn(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ autor: string; nombre: string }> {
  const r = await fetchImpl(`${API}/v2/userinfo`, { headers: { authorization: `Bearer ${accessToken}` } });
  const j = (await r.json().catch(() => ({}))) as { sub?: string; name?: string };
  if (!r.ok || !j.sub) throw new Error(`No pude leer el perfil de LinkedIn (${r.status})`);
  return { autor: `urn:li:person:${j.sub}`, nombre: j.name ?? "LinkedIn" };
}

/** Caracteres reservados del "little text format" de LinkedIn: se escapan con barra invertida. */
const RESERVADOS = /[\\|{}@[\]()<>#*_~]/g;
const escapar = (s: string) => s.replace(RESERVADOS, (c) => `\\${c}`);

/** Texto del post en little text format: cuerpo escapado + hashtags como plantilla clickeable. */
export function comentarioLinkedIn(b: Pick<Borrador, "cuerpo" | "hashtags">): string {
  const tags = b.hashtags
    .map((h) => h.replace(/^#/, "").replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean)
    .map((h) => `{hashtag|\\#|${h}}`);
  return tags.length ? `${escapar(b.cuerpo)}\n\n${tags.join(" ")}` : escapar(b.cuerpo);
}

export const urlPostLinkedIn = (urn: string) => `https://www.linkedin.com/feed/update/${urn}/`;

/** Publica un post de texto. Devuelve el URN del post. Lanza ErrorPublicacion. */
export async function publicarEnLinkedIn(
  entrada: { accessToken: string; autor: string; borrador: Pick<Borrador, "cuerpo" | "hashtags">; version?: string },
  opciones: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<{ externalId: string; url: string }> {
  const fetchImpl = opciones.fetchImpl ?? fetch;
  let r: Response;
  try {
    r = await fetchImpl(`${API}/rest/posts`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${entrada.accessToken}`,
        "content-type": "application/json",
        "x-restli-protocol-version": "2.0.0",
        "linkedin-version": entrada.version ?? "202611",
      },
      body: JSON.stringify({
        author: entrada.autor,
        commentary: comentarioLinkedIn(entrada.borrador),
        visibility: "PUBLIC",
        distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
        lifecycleState: "PUBLISHED",
        isReshareDisabledByAuthor: false,
      }),
      signal: AbortSignal.timeout(opciones.timeoutMs ?? 30_000),
    });
  } catch (e) {
    // Sin respuesta: el post pudo haberse creado.
    throw new ErrorPublicacion(`Sin respuesta de LinkedIn: ${e instanceof Error ? e.message : String(e)}`, true);
  }
  if (r.status === 201) {
    const urn = r.headers.get("x-restli-id");
    if (!urn) throw new ErrorPublicacion("LinkedIn respondió 201 sin id del post", true);
    return { externalId: urn, url: urlPostLinkedIn(urn) };
  }
  const detalle = await r.text().catch(() => "");
  const mensaje = `LinkedIn ${r.status}: ${detalle.slice(0, 300)}`;
  // 5xx: el servidor pudo haber creado el post antes de fallar. 4xx: rechazado, no se publicó.
  throw new ErrorPublicacion(mensaje, r.status >= 500);
}
