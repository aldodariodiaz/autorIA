import { describe, expect, it } from "vitest";
import { cifrar, descifrar } from "../src/cifrado.ts";
import { comentarioLinkedIn, ErrorPublicacion, publicarEnLinkedIn, urlAutorizacionLinkedIn } from "../src/linkedin.ts";

const CLAVE = Buffer.alloc(32, 7).toString("base64");

describe("cifrado de tokens", () => {
  it("cifra y descifra; con otra clave falla", () => {
    const c = cifrar("token-secreto", CLAVE);
    expect(c).not.toContain("token-secreto");
    expect(descifrar(c, CLAVE)).toBe("token-secreto");
    expect(() => descifrar(c, Buffer.alloc(32, 8).toString("base64"))).toThrow();
    expect(() => cifrar("x", "corta")).toThrow(/32 bytes/);
  });
});

describe("LinkedIn", () => {
  it("escapa reservados y convierte hashtags en plantillas", () => {
    const t = comentarioLinkedIn({ cuerpo: "Túnel (saliente) #1 con @todos y [link]", hashtags: ["Homelab", "#Self-Hosting"] });
    expect(t).toBe(String.raw`Túnel \(saliente\) \#1 con \@todos y \[link\]` + "\n\n" + String.raw`{hashtag|\#|Homelab} {hashtag|\#|SelfHosting}`);
  });

  it("pide los scopes para publicar en el perfil", () => {
    const u = new URL(urlAutorizacionLinkedIn({ clientId: "id", clientSecret: "s", redirectUri: "https://x/cb" }, "st"));
    expect(u.searchParams.get("scope")).toBe("openid profile w_member_social");
    expect(u.searchParams.get("state")).toBe("st");
  });

  const publicar = (fetchImpl: typeof fetch) =>
    publicarEnLinkedIn({ accessToken: "t", autor: "urn:li:person:1", borrador: { cuerpo: "Hola", hashtags: [] } }, { fetchImpl });

  it("201 devuelve el URN y la URL del post", async () => {
    let cuerpo: Record<string, unknown> = {};
    const r = await publicar(async (_u, init) => {
      cuerpo = JSON.parse(String(init!.body));
      return new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:9" } });
    });
    expect(r).toEqual({ externalId: "urn:li:share:9", url: "https://www.linkedin.com/feed/update/urn:li:share:9/" });
    expect(cuerpo).toMatchObject({ author: "urn:li:person:1", commentary: "Hola", lifecycleState: "PUBLISHED" });
  });

  it("clasifica errores: 4xx rechazado, 5xx y sin respuesta ambiguos", async () => {
    const error = async (f: typeof fetch) => {
      try {
        await publicar(f);
      } catch (e) {
        return e as ErrorPublicacion;
      }
      throw new Error("no lanzó");
    };
    expect((await error(async () => new Response("no", { status: 403 }))).ambiguo).toBe(false);
    expect((await error(async () => new Response("caído", { status: 503 }))).ambiguo).toBe(true);
    expect(
      (await error(async () => {
        throw new TypeError("fetch failed");
      })).ambiguo,
    ).toBe(true);
  });
});

describe("LinkedIn con imagen", () => {
  type Llamada = { url: string; method: string; body?: unknown };
  function falso(estados: string[], fallarEn?: string) {
    const llamadas: Llamada[] = [];
    const f = (async (u: string | URL | Request, init?: RequestInit) => {
      const url = String(u);
      llamadas.push({ url, method: init?.method ?? "GET", body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body });
      if (fallarEn && url.includes(fallarEn)) return new Response("no", { status: 400 });
      if (url.includes("initializeUpload"))
        return Response.json({ value: { uploadUrl: "https://upload.example/x", image: "urn:li:image:A1" } });
      if (url.startsWith("https://upload.example")) return new Response(null, { status: 201 });
      if (url.includes("/rest/images/")) return Response.json({ status: estados.shift() ?? "AVAILABLE" });
      return new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:7" } });
    }) as typeof fetch;
    return { f, llamadas };
  }
  const entrada = {
    accessToken: "t",
    autor: "urn:li:person:1",
    borrador: { cuerpo: "Hola", hashtags: [] },
    imagen: { png: Buffer.from([1, 2, 3]), altText: "Diagrama" },
  };

  it("sube, espera AVAILABLE y publica con la imagen", async () => {
    const { f, llamadas } = falso(["PROCESSING", "AVAILABLE"]);
    const r = await publicarEnLinkedIn(entrada, { fetchImpl: f, esperarMs: 1 });
    expect(r.externalId).toBe("urn:li:share:7");
    expect(llamadas.map((l) => l.method)).toEqual(["POST", "PUT", "GET", "GET", "POST"]);
    expect(llamadas[0]!.body).toEqual({ initializeUploadRequest: { owner: "urn:li:person:1" } });
    expect(llamadas.at(-1)!.body).toMatchObject({ content: { media: { id: "urn:li:image:A1", altText: "Diagrama" } } });
  });

  it("si la imagen falla, no crea el post y el error no es ambiguo", async () => {
    const { f, llamadas } = falso([], "upload.example");
    const e = await publicarEnLinkedIn(entrada, { fetchImpl: f, esperarMs: 1 }).catch((x) => x as ErrorPublicacion);
    expect(e).toBeInstanceOf(ErrorPublicacion);
    expect((e as ErrorPublicacion).ambiguo).toBe(false);
    expect(llamadas.some((l) => l.url.endsWith("/rest/posts"))).toBe(false);
  });
});
