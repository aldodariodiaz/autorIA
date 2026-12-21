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

const cabecerasRest = (accessToken: string, version: string) => ({
  authorization: `Bearer ${accessToken}`,
  "content-type": "application/json",
  "x-restli-protocol-version": "2.0.0",
  "linkedin-version": version,
});

/**
 * Sube una imagen (Images API) y espera a que esté AVAILABLE. Cualquier falla acá es NO ambigua:
 * todavía no se creó ningún post.
 */
export async function subirImagenLinkedIn(
  entrada: { accessToken: string; autor: string; png: Buffer; version?: string },
  opciones: { fetchImpl?: typeof fetch; esperarMs?: number; intentos?: number } = {},
): Promise<string> {
  const fetchImpl = opciones.fetchImpl ?? fetch;
  const version = entrada.version ?? "202611";
  const fallo = (m: string) => new ErrorPublicacion(`Imagen no subida (no se publicó nada): ${m}`, false);
  try {
    const ini = await fetchImpl(`${API}/rest/images?action=initializeUpload`, {
      method: "POST",
      headers: cabecerasRest(entrada.accessToken, version),
      body: JSON.stringify({ initializeUploadRequest: { owner: entrada.autor } }),
      signal: AbortSignal.timeout(30_000),
    });
    const j = (await ini.json().catch(() => ({}))) as { value?: { uploadUrl?: string; image?: string } };
    if (!ini.ok || !j.value?.uploadUrl || !j.value.image) throw fallo(`initializeUpload ${ini.status}`);
    const subida = await fetchImpl(j.value.uploadUrl, {
      method: "PUT",
      headers: { authorization: `Bearer ${entrada.accessToken}` },
      body: new Uint8Array(entrada.png),
      signal: AbortSignal.timeout(60_000),
    });
    if (!subida.ok) throw fallo(`upload ${subida.status}`);
    const urn = j.value.image;
    for (let i = 0; i < (opciones.intentos ?? 15); i++) {
      const e = await fetchImpl(`${API}/rest/images/${encodeURIComponent(urn)}`, {
        headers: cabecerasRest(entrada.accessToken, version),
        signal: AbortSignal.timeout(15_000),
      });
      const estado = ((await e.json().catch(() => ({}))) as { status?: string }).status;
      if (estado === "AVAILABLE") return urn;
      if (estado === "PROCESSING_FAILED") throw fallo("LinkedIn no pudo procesar la imagen");
      await new Promise((r) => setTimeout(r, opciones.esperarMs ?? 2000));
    }
    throw fallo("la imagen no quedó disponible a tiempo");
  } catch (e) {
    if (e instanceof ErrorPublicacion) throw e;
    throw fallo(e instanceof Error ? e.message : String(e));
  }
}

/** Publica un post (con imagen opcional). Devuelve el URN del post. Lanza ErrorPublicacion. */
export async function publicarEnLinkedIn(
  entrada: {
    accessToken: string;
    autor: string;
    borrador: Pick<Borrador, "cuerpo" | "hashtags">;
    imagen?: { png: Buffer; altText: string };
    version?: string;
  },
  opciones: { fetchImpl?: typeof fetch; timeoutMs?: number; esperarMs?: number } = {},
): Promise<{ externalId: string; url: string }> {
  const fetchImpl = opciones.fetchImpl ?? fetch;
  const version = entrada.version ?? "202611";
  const media = entrada.imagen
    ? {
        id: await subirImagenLinkedIn(
          { accessToken: entrada.accessToken, autor: entrada.autor, png: entrada.imagen.png, version },
          { fetchImpl, esperarMs: opciones.esperarMs },
        ),
        altText: entrada.imagen.altText.slice(0, 4000),
      }
    : null;
  let r: Response;
  try {
    r = await fetchImpl(`${API}/rest/posts`, {
      method: "POST",
      headers: cabecerasRest(entrada.accessToken, version),
      body: JSON.stringify({
        author: entrada.autor,
        commentary: comentarioLinkedIn(entrada.borrador),
        ...(media ? { content: { media } } : {}),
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
