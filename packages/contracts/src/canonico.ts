import { createHash } from "node:crypto";

function canonico(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(canonico);
  if (valor && typeof valor === "object" && !(valor instanceof Date)) {
    return Object.fromEntries(
      Object.entries(valor as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonico(v)]),
    );
  }
  return valor;
}

/** SHA-256 de la serialización canónica (claves ordenadas): estable ante el orden de campos. */
export function hashCanonico(valor: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonico(valor))).digest("hex");
}
