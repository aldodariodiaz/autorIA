import { createHash } from "node:crypto";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

export const BRIEF_VERSION = 1 as const;

export const FUENTES = ["telegram", "claude-code", "claude", "chatgpt", "orca", "panel", "otro"] as const;
export const CANALES = ["linkedin", "instagram"] as const;

const texto = (max: number) => z.string().trim().min(1).max(max);
const lista = (max: number) =>
  z
    .array(texto(500))
    .max(max)
    .default([]);

export const BriefSchema = z.strictObject({
  autoria: z.literal(BRIEF_VERSION),
  fuente: z.enum(FUENTES),
  titulo: texto(200),
  que_hice: texto(8000),
  problema: texto(4000).optional(),
  decisiones: lista(20),
  tradeoffs: texto(4000).optional(),
  resultados_reales: texto(4000).optional(),
  no_mencionar: lista(50),
  angulos_sugeridos: lista(10),
  canales: z.array(z.enum(CANALES)).min(1).default([...CANALES]),
  enlaces: z.array(z.url()).max(20).default([]),
});

export type Brief = z.infer<typeof BriefSchema>;
export type BriefInput = z.input<typeof BriefSchema>;

export type BriefResult =
  | { ok: true; brief: Brief }
  | { ok: false; problemas: string[] };

function describirProblemas(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const campo = issue.path.join(".") || "(raíz)";
    if (issue.code === "invalid_type" && issue.input === undefined) return `Falta el campo «${campo}».`;
    if (issue.code === "unrecognized_keys") return `Campos desconocidos: ${issue.keys.join(", ")}.`;
    return `«${campo}»: ${issue.message}`;
  });
}

export function validarBrief(input: unknown): BriefResult {
  const r = BriefSchema.safeParse(input);
  return r.success ? { ok: true, brief: r.data } : { ok: false, problemas: describirProblemas(r.error) };
}

const MARCA = /^\s*autoria\s*:\s*\d+\s*$/m;

/** Indica si un texto libre (p. ej. mensaje de Telegram) contiene un brief estructurado. */
export function pareceBrief(textoLibre: string): boolean {
  return MARCA.test(textoLibre);
}

/**
 * Extrae y valida un brief en YAML (o JSON) desde texto pegado, con o sin bloque ```.
 * `fuentePorDefecto` se usa si el bloque no declara `fuente`.
 */
export function parsearBriefTexto(textoLibre: string, fuentePorDefecto: Brief["fuente"]): BriefResult {
  const cerco = textoLibre.match(/```(?:ya?ml|json)?\s*\n([\s\S]*?)```/i);
  const cuerpo = cerco?.[1] ?? textoLibre;

  let datos: unknown;
  try {
    datos = parseYaml(cuerpo);
  } catch (e) {
    return { ok: false, problemas: [`El bloque no es YAML válido: ${(e as Error).message.split("\n")[0]}`] };
  }
  if (datos === null || typeof datos !== "object" || Array.isArray(datos)) {
    return { ok: false, problemas: ["El brief debe ser un objeto con campos (autoria, fuente, titulo, que_hice...)."] };
  }
  const obj = datos as Record<string, unknown>;
  return validarBrief({ fuente: fuentePorDefecto, ...obj });
}

function canonico(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(canonico);
  if (valor && typeof valor === "object") {
    return Object.fromEntries(
      Object.entries(valor as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonico(v)]),
    );
  }
  return valor;
}

/** Hash estable del brief validado, usado como clave de idempotencia. */
export function hashBrief(brief: Brief): string {
  return createHash("sha256").update(JSON.stringify(canonico(brief))).digest("hex");
}
