import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM para tokens de redes sociales. Formato: v1.<iv>.<tag>.<datos> (base64url).

function clave(claveB64: string): Buffer {
  const k = Buffer.from(claveB64, "base64");
  if (k.length !== 32) throw new Error("AUTORIA_CLAVE_CIFRADO debe ser 32 bytes en base64 (openssl rand -base64 32)");
  return k;
}

export function cifrar(texto: string, claveB64: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", clave(claveB64), iv);
  const datos = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return ["v1", iv, c.getAuthTag(), datos].map((x) => (typeof x === "string" ? x : x.toString("base64url"))).join(".");
}

export function descifrar(cifrado: string, claveB64: string): string {
  const [v, iv, tag, datos] = cifrado.split(".");
  if (v !== "v1" || !iv || !tag || !datos) throw new Error("Formato de dato cifrado desconocido");
  const d = createDecipheriv("aes-256-gcm", clave(claveB64), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(datos, "base64url")), d.final()]).toString("utf8");
}
