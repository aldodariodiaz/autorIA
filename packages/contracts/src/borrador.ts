import { z } from "zod";

export const TIPOS_AFIRMACION = ["conceptual", "experiencia", "resultado"] as const;

/**
 * Salida estructurada del redactor IA para un canal.
 * Todos los campos son obligatorios (requisito de structured outputs); usar "" o [] si no aplica.
 */
export const BorradorSchema = z.object({
  cuerpo: z.string().describe("Texto completo del post (LinkedIn) o caption (Instagram), listo para publicar."),
  hashtags: z.array(z.string()).describe("Hashtags sin el símbolo #."),
  placas: z
    .array(z.object({ titulo: z.string(), texto: z.string() }))
    .describe("Placas del carrusel de Instagram, en orden. Vacío si el formato no es carrusel."),
  media_brief: z.string().describe("Descripción de la imagen o diagrama sugerido, sin datos privados."),
  alt_text: z.string().describe("Texto alternativo accesible para la imagen principal."),
  afirmaciones: z
    .array(z.object({ texto: z.string(), tipo: z.enum(TIPOS_AFIRMACION) }))
    .describe(
      "Afirmaciones relevantes del texto. conceptual: explicación general; experiencia: algo que el autor hizo (respaldado por que_hice); resultado: resultado o métrica (solo si está en resultados_reales).",
    ),
  incertidumbres: z.array(z.string()).describe("Dudas o faltantes de contexto que el autor debería revisar."),
});

export type Borrador = z.infer<typeof BorradorSchema>;

export const FORMATOS = ["TEXT", "TEXT_IMAGE", "CAROUSEL"] as const;
export type Formato = (typeof FORMATOS)[number];
