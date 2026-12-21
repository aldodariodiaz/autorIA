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
