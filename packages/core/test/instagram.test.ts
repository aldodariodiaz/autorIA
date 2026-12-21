import { describe, expect, it } from "vitest";
import {
  comprobarImagenPublica,
  intercambiarCodigoInstagram,
  leyendaInstagram,
  publicarEnInstagram,
  urlAutorizacionInstagram,
  urlMediaPublica,
  verificarFirmaMedia,
} from "../src/instagram.ts";
import { ErrorPublicacion } from "../src/linkedin.ts";

const CLAVE = Buffer.alloc(32, 7).toString("base64");
const T = "11111111-1111-1111-1111-111111111111";
const V = "22222222-2222-2222-2222-222222222222";

describe("Instagram: OAuth", () => {
  const cfg = { appId: "123456", appSecret: "secreto-largo", redirectUri: "https://x/api/oauth/instagram/callback" };

  it("pide los scopes de publicación", () => {
    const u = new URL(urlAutorizacionInstagram(cfg, "st"));
    expect(u.origin + u.pathname).toBe("https://www.instagram.com/oauth/authorize");
    expect(u.searchParams.get("scope")).toBe("instagram_business_basic,instagram_business_content_publish");
    expect(u.searchParams.get("state")).toBe("st");
  });

  it("cambia el código (sin #_) por token largo, con respuesta envuelta en data", async () => {
    const llamadas: string[] = [];
    const t = await intercambiarCodigoInstagram(cfg, "abc#_", (async (u: string | URL | Request, init?: RequestInit) => {
      llamadas.push(String(u));
      if (String(u).includes("api.instagram.com")) {
        expect(new URLSearchParams(String(init!.body)).get("code")).toBe("abc");
        return Response.json({ data: [{ access_token: "corto", user_id: "9", permissions: "instagram_business_basic" }] });
      }
      expect(new URL(String(u)).searchParams.get("access_token")).toBe("corto");
      return Response.json({ access_token: "largo", token_type: "bearer", expires_in: 5184000 });
    }) as typeof fetch);
    expect(t.accessToken).toBe("largo");
    expect(t.expiraEn.getTime()).toBeGreaterThan(Date.now() + 59 * 86_400_000);
    expect(llamadas[1]).toContain("grant_type=ig_exchange_token");
  });
});

describe("Instagram: URLs firmadas", () => {
  const m = { tenantId: T, versionId: V, pieza: "0" };

  it("firma y verifica; rechaza otra pieza, otra clave o vencida", () => {
    const ahora = Date.now();
    const u = new URL(urlMediaPublica("https://autoria.x/", m, CLAVE, ahora));
    expect(u.pathname).toBe(`/api/publico/media/${T}/${V}/0.jpg`);
    const e = Number(u.searchParams.get("e"));
    const s = u.searchParams.get("s")!;
    expect(verificarFirmaMedia(m, e, s, CLAVE, ahora)).toBe(true);
    expect(verificarFirmaMedia({ ...m, pieza: "1" }, e, s, CLAVE, ahora)).toBe(false);
    expect(verificarFirmaMedia(m, e, s, Buffer.alloc(32, 8).toString("base64"), ahora)).toBe(false);
    expect(verificarFirmaMedia(m, e, s, CLAVE, ahora + 3 * 3600_000)).toBe(false);
    expect(verificarFirmaMedia(m, e, "x", CLAVE, ahora)).toBe(false);
  });

  it("detecta que la imagen no es pública (Access la redirige al login)", async () => {
    const e = await comprobarImagenPublica("https://x/a.jpg", (async () =>
      new Response(null, { status: 302, headers: { location: "https://login" } })) as typeof fetch).catch((x) => x);
    expect(e).toBeInstanceOf(ErrorPublicacion);
    expect((e as ErrorPublicacion).ambiguo).toBe(false);
    await expect(
      comprobarImagenPublica("https://x/a.jpg", (async () => new Response("x", { headers: { "content-type": "image/jpeg" } })) as typeof fetch),
    ).resolves.toBeUndefined();
  });
});

describe("Instagram: publicación", () => {
  it("caption con hashtags normalizados", () => {
    expect(leyendaInstagram({ cuerpo: " Hola ", hashtags: ["Homelab", "#Self-Hosting"] })).toBe("Hola\n\n#Homelab #SelfHosting");
  });

  type Llamada = { url: string; method: string; params: URLSearchParams };
  function falso(opciones: { estados?: string[]; publicar?: () => Response | Promise<Response>; fallarContenedor?: boolean } = {}) {
    const llamadas: Llamada[] = [];
    let n = 0;
    const f = (async (u: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(u));
      const method = init?.method ?? "GET";
      llamadas.push({ url: url.pathname, method, params: method === "POST" ? new URLSearchParams(String(init!.body)) : url.searchParams });
      if (url.pathname.endsWith("/media")) {
        if (opciones.fallarContenedor) return Response.json({ error: { message: "Only photo or video can be accepted as media type." } }, { status: 400 });
        return Response.json({ id: `C${++n}` });
      }
      if (url.pathname.endsWith("/media_publish")) return opciones.publicar ? opciones.publicar() : Response.json({ id: "M1" });
      if (url.searchParams.get("fields") === "status_code") return Response.json({ status_code: opciones.estados?.shift() ?? "FINISHED" });
      if (url.searchParams.get("fields") === "permalink") return Response.json({ permalink: "https://www.instagram.com/p/abc/" });
      return new Response("?", { status: 404 });
    }) as typeof fetch;
    return { f, llamadas };
  }
  const entrada = { accessToken: "t", autor: "178", caption: "Texto", imagenes: ["https://i/0.jpg", "https://i/1.jpg", "https://i/2.jpg"] };

  it("carrusel: hijos, contenedor CAROUSEL, espera FINISHED, publica y trae el permalink", async () => {
    const { f, llamadas } = falso({ estados: ["IN_PROGRESS", "FINISHED"] });
    const r = await publicarEnInstagram(entrada, { fetchImpl: f, esperarMs: 1 });
    expect(r).toEqual({ externalId: "M1", url: "https://www.instagram.com/p/abc/" });
    const posts = llamadas.filter((l) => l.method === "POST");
    expect(posts.slice(0, 3).every((p) => p.params.get("is_carousel_item") === "true" && !p.params.has("caption"))).toBe(true);
    expect(posts[3]!.params.get("media_type")).toBe("CAROUSEL");
    expect(posts[3]!.params.get("children")).toBe("C1,C2,C3");
    expect(posts[3]!.params.get("caption")).toBe("Texto");
    expect(posts[4]!.url).toBe("/v27.0/178/media_publish");
    expect(posts[4]!.params.get("creation_id")).toBe("C4");
  });

  it("una sola imagen: contenedor con caption, sin carrusel", async () => {
    const { f, llamadas } = falso();
    await publicarEnInstagram({ ...entrada, imagenes: ["https://i/imagen.jpg"] }, { fetchImpl: f, esperarMs: 1 });
    const posts = llamadas.filter((l) => l.method === "POST");
    expect(posts).toHaveLength(2);
    expect(posts[0]!.params.get("caption")).toBe("Texto");
    expect(posts[0]!.params.has("media_type")).toBe(false);
  });

  it("si un contenedor falla o queda en ERROR, no publica y no es ambiguo", async () => {
    for (const opciones of [{ fallarContenedor: true }, { estados: ["ERROR"] }]) {
      const { f, llamadas } = falso(opciones);
      const e = (await publicarEnInstagram(entrada, { fetchImpl: f, esperarMs: 1 }).catch((x) => x)) as ErrorPublicacion;
      expect(e).toBeInstanceOf(ErrorPublicacion);
      expect(e.ambiguo).toBe(false);
      expect(llamadas.some((l) => l.url.endsWith("/media_publish"))).toBe(false);
    }
  });

  it("media_publish: 4xx rechazado; 5xx o sin respuesta, ambiguo", async () => {
    const caso = async (publicar: () => Response | Promise<Response>) =>
      ((await publicarEnInstagram(entrada, { fetchImpl: falso({ publicar }).f, esperarMs: 1 }).catch((x) => x)) as ErrorPublicacion).ambiguo;
    expect(await caso(() => Response.json({ error: { message: "limit" } }, { status: 400 }))).toBe(false);
    expect(await caso(() => new Response("caído", { status: 502 }))).toBe(true);
    expect(
      await caso(() => {
        throw new TypeError("fetch failed");
      }),
    ).toBe(true);
  });
});
