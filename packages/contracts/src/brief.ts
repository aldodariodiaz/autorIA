import { hashCanonico } from "./canonico.ts";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

export const BRIEF_VERSION = 1 as const;

export const FUENTES = ["telegram", "claude-code", "claude", "chatgpt", "orca", "panel", "otro"] as const;
export const CANALES = ["linkedin", "instagram"] as const;

/** Categorías editoriales (docs/AUTORIA.md). */
export const CATEGORIAS = [
  "novedades",
  "arquitectura",
  "innovacion",
  "soluciones",
  "experimentacion",
  "reflexiones",
  "conocimiento",
  "negocio",
  "iot_infraestructura",
] as const;
export type Categoria = (typeof CATEGORIAS)[number];

export const ETIQUETA_CATEGORIA: Record<Categoria, string> = {
  novedades: "Novedades",
  arquitectura: "Arquitectura",
  innovacion: "Innovación",
  soluciones: "Soluciones",
  experimentacion: "Experimentación",
  reflexiones: "Reflexiones",
  conocimiento: "Conocimiento",
  negocio: "Negocio",
  iot_infraestructura: "IoT e infraestructura",
};

const texto = (max: number) => z.string().trim().min(1).max(max);
const lista = (max: number) =>
  z
    .array(texto(500))
    .max(max)
    .default([]);

/** Campos del brief sin la versión; se reutiliza como input de la herramienta MCP. */
export const BriefCamposSchema = z.strictObject({
  fuente: z.enum(FUENTES).describe("Herramienta desde la que se envía el aporte."),
  titulo: texto(200).describe("Tópico en una línea, sin nombres de clientes ni empleador."),
  que_hice: texto(8000).describe("Contexto principal: qué se hizo, probó, descubrió o decidió."),
  problema: texto(4000).optional().describe("Problema o motivación que originó el trabajo."),
  decisiones: lista(20).describe("Decisiones técnicas tomadas, una por elemento."),
  tradeoffs: texto(4000).optional().describe("Ventajas, costos y riesgos de las decisiones."),
  resultados_reales: texto(4000)
    .optional()
    .describe(
      "SOLO resultados que ocurrieron de verdad y el usuario puede respaldar. Omitir si no hay: el contenido será conceptual. Nunca estimar ni inventar.",
    ),
  no_mencionar: lista(50).describe(
    "Nombres de clientes, empleador, productos propios, personas o datos identificables que aparecen en el contexto y no deben publicarse.",
  ),
  angulos_sugeridos: lista(10).describe("Enfoques editoriales posibles para el tema."),
  categoria: z
    .enum(CATEGORIAS)
    .optional()
    .describe(
      "Categoría editorial: novedades (algo nuevo del ecosistema), arquitectura, innovacion, soluciones (problema resuelto), experimentacion, reflexiones, conocimiento (conceptos y fundamentos), negocio, iot_infraestructura.",
    ),
  canales: z
    .array(z.enum(CANALES))
    .min(1)
    .default([...CANALES])
    .describe("Canales destino; por defecto ambos."),
  enlaces: z.array(z.url()).max(20).default([]).describe("URLs públicas de referencia."),
});

export const BriefSchema = z.strictObject({
  autoria: z.literal(BRIEF_VERSION),
  ...BriefCamposSchema.shape,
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

/** Hash estable del brief validado, usado como clave de idempotencia. */
export function hashBrief(brief: Brief): string {
  return hashCanonico(brief);
}
