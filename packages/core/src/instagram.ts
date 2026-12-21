import type { Borrador } from "@autoria/contracts";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { ErrorPublicacion } from "./linkedin.ts";

// Cliente mínimo de la "Instagram API with Instagram Login" (cuenta profesional, sin Página de Facebook):
// OAuth, token de larga duración renovable y publicación de imagen o carrusel por contenedores.
// Instagram descarga las imágenes desde URLs públicas: AutorIA las sirve firmadas y con vencimiento.

export const SCOPES_INSTAGRAM = ["instagram_business_basic", "instagram_business_content_publish"];
export const VERSION_GRAPH_INSTAGRAM = "v27.0";
const GRAPH = "https://graph.instagram.com";

export type ConfigInstagram = { appId: string; appSecret: string; redirectUri: string };

export function urlAutorizacionInstagram(c: ConfigInstagram, state: string): string {
  const q = new URLSearchParams({
    client_id: c.appId,
    redirect_uri: c.redirectUri,
    response_type: "code",
    scope: SCOPES_INSTAGRAM.join(","),
    state,
  });
  return `https://www.instagram.com/oauth/authorize?${q}`;
}

type Json = Record<string, unknown>;
const leerJson = async (r: Response): Promise<Json> => ((await r.json().catch(() => ({}))) as Json) ?? {};
/** Algunas respuestas vienen envueltas en { data: [ ... ] }. */
const desenvolver = (j: Json): Json => (Array.isArray(j.data) && j.data[0] && typeof j.data[0] === "object" ? (j.data[0] as Json) : j);
const errorGraph = (j: Json) => {
  const e = j.error as { message?: string; error_user_msg?: string } | undefined;
  return e?.error_user_msg ?? e?.message ?? (typeof j.error_message === "string" ? j.error_message : "");
};

export type TokenInstagram = { accessToken: string; expiraEn: Date; scopes: string };

/** Cambia el código por un token corto y éste por uno de larga duración (~60 días). */
export async function intercambiarCodigoInstagram(
  c: ConfigInstagram,
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TokenInstagram> {
  const r = await fetchImpl("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: c.appId,
      client_secret: c.appSecret,
      grant_type: "authorization_code",
      redirect_uri: c.redirectUri,
      code: code.replace(/#_$/, ""),
    }),
  });
  const j = desenvolver(await leerJson(r));
  if (!r.ok || typeof j.access_token !== "string") throw new Error(`Instagram rechazó el código: ${errorGraph(j) || r.status}`);
  const permisos = Array.isArray(j.permissions) ? j.permissions.join(",") : String(j.permissions ?? "");

  const q = new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: c.appSecret, access_token: j.access_token });
  const l = await fetchImpl(`${GRAPH}/access_token?${q}`);
  const lj = await leerJson(l);
  if (!l.ok || typeof lj.access_token !== "string") throw new Error(`No pude obtener el token de larga duración: ${errorGraph(lj) || l.status}`);
  return { accessToken: lj.access_token, expiraEn: new Date(Date.now() + Number(lj.expires_in ?? 0) * 1000), scopes: permisos };
}

/** Renueva un token de larga duración (debe tener más de 24 h y estar vigente). Otros 60 días. */
export async function renovarTokenInstagram(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ accessToken: string; expiraEn: Date }> {
  const q = new URLSearchParams({ grant_type: "ig_refresh_token", access_token: accessToken });
  const r = await fetchImpl(`${GRAPH}/refresh_access_token?${q}`);
  const j = await leerJson(r);
  if (!r.ok || typeof j.access_token !== "string") throw new Error(`Instagram no renovó el token: ${errorGraph(j) || r.status}`);
  return { accessToken: j.access_token, expiraEn: new Date(Date.now() + Number(j.expires_in ?? 0) * 1000) };
}

/** Cuenta profesional del token: autor = user_id (IG ID), nombre = @usuario. */
export async function usuarioInstagram(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
  version = VERSION_GRAPH_INSTAGRAM,
): Promise<{ autor: string; nombre: string }> {
  const q = new URLSearchParams({ fields: "user_id,username", access_token: accessToken });
  const r = await fetchImpl(`${GRAPH}/${version}/me?${q}`);
  const j = desenvolver(await leerJson(r));
  if (!r.ok || !j.user_id) throw new Error(`No pude leer la cuenta de Instagram: ${errorGraph(j) || r.status}`);
  return { autor: String(j.user_id), nombre: j.username ? `@${String(j.username)}` : "Instagram" };
}

/** Caption: cuerpo + hashtags, dentro del límite de 2200 caracteres. */
export function leyendaInstagram(b: Pick<Borrador, "cuerpo" | "hashtags">): string {
  const tags = b.hashtags
    .map((h) => h.replace(/^#/, "").replace(/[^\p{L}\p{N}_]/gu, ""))
    .filter(Boolean)
    .map((h) => `#${h}`)
    .join(" ");
  const texto = tags ? `${b.cuerpo.trim()}\n\n${tags}` : b.cuerpo.trim();
  return texto.slice(0, 2200);
}

// ---------- URLs públicas firmadas para que Instagram descargue las imágenes ----------

export type PiezaMedia = { tenantId: string; versionId: string; pieza: string };
const claveFirma = (clave: string) => createHash("sha256").update(`autoria-media-publica:${clave}`).digest();
const firma = (m: PiezaMedia, exp: number, clave: string) =>
  createHmac("sha256", claveFirma(clave)).update(`${m.tenantId}/${m.versionId}/${m.pieza}/${exp}`).digest("base64url");

/** URL pública y temporal (por defecto 2 h) de una pieza en JPEG. */
export function urlMediaPublica(baseUrl: string, m: PiezaMedia, clave: string, ahora = Date.now(), ttlSeg = 7200): string {
  const exp = Math.floor(ahora / 1000) + ttlSeg;
  return `${baseUrl.replace(/\/$/, "")}/api/publico/media/${m.tenantId}/${m.versionId}/${m.pieza}.jpg?e=${exp}&s=${firma(m, exp, clave)}`;
}

export function verificarFirmaMedia(m: PiezaMedia, exp: number, s: string, clave: string, ahora = Date.now()): boolean {
  if (!Number.isInteger(exp) || exp * 1000 < ahora) return false;
  const esperada = Buffer.from(firma(m, exp, clave));
  const dada = Buffer.from(s);
  return esperada.length === dada.length && timingSafeEqual(esperada, dada);
}

// ---------- Publicación ----------

type Opciones = { fetchImpl?: typeof fetch; esperarMs?: number; intentos?: number; version?: string };

/** Comprueba que una URL de imagen responde públicamente (sin login ni redirecciones). No ambiguo. */
export async function comprobarImagenPublica(url: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  let r: Response;
  try {
    r = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
  } catch (e) {
    throw new ErrorPublicacion(`Las imágenes no son accesibles: ${e instanceof Error ? e.message : String(e)}`, false);
  }
  const tipo = r.headers.get("content-type") ?? "";
  await r.body?.cancel().catch(() => {});
  if (r.status !== 200 || !tipo.startsWith("image/jpeg")) {
    throw new ErrorPublicacion(
      `Las imágenes no son públicas (HTTP ${r.status}${tipo ? `, ${tipo.split(";")[0]}` : ""}). ¿Falta el bypass de Cloudflare Access para /api/publico?`,
      false,
    );
  }
}

/**
 * Publica una imagen o un carrusel (2 a 10 imágenes). Hasta media_publish, cualquier falla es NO
 * ambigua (los contenedores no son posts). media_publish sin respuesta o con 5xx es ambiguo.
 */
export async function publicarEnInstagram(
  entrada: { accessToken: string; autor: string; caption: string; imagenes: string[] },
  opciones: Opciones = {},
): Promise<{ externalId: string; url: string }> {
  const fetchImpl = opciones.fetchImpl ?? fetch;
  const api = `${GRAPH}/${opciones.version ?? VERSION_GRAPH_INSTAGRAM}`;
  const { accessToken, autor, caption, imagenes } = entrada;
  if (!imagenes.length || imagenes.length > 10) {
    throw new ErrorPublicacion(`Instagram necesita entre 1 y 10 imágenes; hay ${imagenes.length}`, false);
  }
  const noPublicado = (m: string) => new ErrorPublicacion(`Instagram no publicó nada: ${m}`, false);

  const post = async (ruta: string, params: Record<string, string>) =>
    fetchImpl(`${api}/${ruta}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...params, access_token: accessToken }),
      signal: AbortSignal.timeout(60_000),
    });

  const contenedor = async (params: Record<string, string>): Promise<string> => {
    let r: Response;
    try {
      r = await post(`${autor}/media`, params);
    } catch (e) {
      throw noPublicado(`al crear el contenedor: ${e instanceof Error ? e.message : String(e)}`);
    }
    const j = await leerJson(r);
    if (!r.ok || typeof j.id !== "string") throw noPublicado(`contenedor ${r.status} ${errorGraph(j)}`.trim());
    return j.id;
  };

  let creacion: string;
  try {
    if (imagenes.length === 1) {
      creacion = await contenedor({ image_url: imagenes[0]!, caption });
    } else {
      const hijos: string[] = [];
      for (const url of imagenes) hijos.push(await contenedor({ image_url: url, is_carousel_item: "true" }));
      creacion = await contenedor({ media_type: "CAROUSEL", children: hijos.join(","), caption });
    }

    for (let i = 0; ; i++) {
      const q = new URLSearchParams({ fields: "status_code", access_token: accessToken });
      const e = await fetchImpl(`${api}/${creacion}?${q}`, { signal: AbortSignal.timeout(15_000) });
      const estado = String((await leerJson(e)).status_code ?? "");
      if (estado === "FINISHED") break;
      if (estado === "ERROR" || estado === "EXPIRED") throw noPublicado(`el contenedor quedó en ${estado}`);
      if (estado === "PUBLISHED") throw new ErrorPublicacion("El contenedor ya figura publicado", true);
      if (i + 1 >= (opciones.intentos ?? 36)) throw noPublicado("las imágenes no terminaron de procesarse a tiempo");
      await new Promise((r) => setTimeout(r, opciones.esperarMs ?? 5000));
    }
  } catch (e) {
    if (e instanceof ErrorPublicacion) throw e;
    throw noPublicado(e instanceof Error ? e.message : String(e));
  }

  let r: Response;
  try {
    r = await post(`${autor}/media_publish`, { creation_id: creacion });
  } catch (e) {
    throw new ErrorPublicacion(`Sin respuesta de Instagram al publicar: ${e instanceof Error ? e.message : String(e)}`, true);
  }
  const j = await leerJson(r);
  if (!r.ok || typeof j.id !== "string") {
    const mensaje = `Instagram ${r.status}: ${errorGraph(j).slice(0, 300)}`;
    // 200 sin id o 5xx: pudo haberse publicado. 4xx: rechazado.
    throw new ErrorPublicacion(mensaje, r.ok || r.status >= 500);
  }

  // Ya está publicado: si el permalink falla, se informa igual con el perfil.
  let url = "https://www.instagram.com/";
  try {
    const q = new URLSearchParams({ fields: "permalink", access_token: accessToken });
    const p = await leerJson(await fetchImpl(`${api}/${j.id}?${q}`, { signal: AbortSignal.timeout(15_000) }));
    if (typeof p.permalink === "string" && p.permalink.startsWith("https://")) url = p.permalink;
  } catch {
    // sin permalink
  }
  return { externalId: j.id, url };
}
