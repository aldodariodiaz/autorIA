import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { emailDeTokenAccess } from "../lib/access";

const equipo = "equipo.cloudflareaccess.com";
const aud = "a".repeat(64);
let privada: CryptoKey;
let ajena: CryptoKey;
let claves: ReturnType<typeof createLocalJWKSet>;

beforeAll(async () => {
  const par = await generateKeyPair("RS256");
  privada = par.privateKey;
  ajena = (await generateKeyPair("RS256")).privateKey;
  claves = createLocalJWKSet({ keys: [{ ...(await exportJWK(par.publicKey)), kid: "k1", alg: "RS256" }] });
});

const token = (o: { email?: string; aud?: string; iss?: string; exp?: string; clave?: CryptoKey } = {}) =>
  new SignJWT(o.email === undefined ? { email: "ana@ejemplo.com" } : o.email ? { email: o.email } : {})
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(o.iss ?? `https://${equipo}`)
    .setAudience(o.aud ?? aud)
    .setIssuedAt()
    .setExpirationTime(o.exp ?? "5m")
    .sign(o.clave ?? privada);

const verificar = async (t: string | null) => emailDeTokenAccess(t, { claves, equipo, aud: [aud, "b".repeat(64)] });

describe("emailDeTokenAccess", () => {
  it("un token válido de Access devuelve su email", async () => {
    expect(await verificar(await token())).toBe("ana@ejemplo.com");
  });

  it("rechaza tokens de otra app, otro equipo, vencidos o firmados con otra clave", async () => {
    expect(await verificar(await token({ aud: "c".repeat(64) }))).toBeNull();
    expect(await verificar(await token({ iss: "https://otro.cloudflareaccess.com" }))).toBeNull();
    expect(await verificar(await token({ exp: "-1m" }))).toBeNull();
    expect(await verificar(await token({ clave: ajena }))).toBeNull();
  });

  it("sin token, basura o sin email no hay identidad", async () => {
    expect(await verificar(null)).toBeNull();
    expect(await verificar("no.es.un-token")).toBeNull();
    expect(await verificar(await token({ email: "" }))).toBeNull();
  });
});
