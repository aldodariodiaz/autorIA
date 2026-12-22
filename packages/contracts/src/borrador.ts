import { z } from "zod";

export const TIPOS_AFIRMACION = ["conceptual", "experiencia", "resultado"] as const;

/**
 * Salida estructurada del redactor IA para un canal.
 * Todos los campos son obligatorios (requisito de structured outputs); usar "" o [] si no aplica.
 */
export const TIPOS_IMAGEN = ["frase", "flujo", "comparacion"] as const;

/**
 * Imagen representativa como ESPECIFICACIÓN (no píxeles): AutorIA la dibuja de forma determinística
 * con la identidad visual. Al ser parte del borrador, entra en el hash y en la aprobación.
 */
export const ImagenSchema = z.object({
  tipo: z
    .enum(TIPOS_IMAGEN)
    .describe("frase: una idea clave en grande. flujo: pasos conectados (uno o más carriles). comparacion: dos columnas."),
  titulo: z.string().describe("Título corto de la imagen (hasta 60 caracteres)."),
  subtitulo: z.string().describe("Bajada opcional (hasta 90 caracteres). \"\" si no hace falta."),
  carriles: z
    .array(z.object({ etiqueta: z.string(), pasos: z.array(z.string()) }))
    .describe("Solo flujo: 1 a 3 carriles con 2 a 4 pasos de hasta 18 caracteres cada uno. [] en otros tipos."),
  columnas: z
    .array(z.object({ titulo: z.string(), items: z.array(z.string()) }))
    .describe("Solo comparacion: exactamente 2 columnas con 2 a 4 ítems de hasta 40 caracteres. [] en otros tipos."),
  destacado: z.string().describe("Texto exacto de un paso o ítem a resaltar con el color de acento. \"\" si ninguno."),
});

export type Imagen = z.infer<typeof ImagenSchema>;

export const BorradorSchema = z.object({
  cuerpo: z.string().describe("Texto completo del post (LinkedIn) o caption (Instagram), listo para publicar."),
  hashtags: z.array(z.string()).describe("Hashtags sin el símbolo #."),
  placas: z
    .array(z.object({ titulo: z.string(), texto: z.string() }))
    .describe("Placas del carrusel de Instagram, en orden. Vacío si el formato no es carrusel."),
  media_brief: z.string().describe("Descripción de la imagen o diagrama sugerido, sin datos privados."),
  imagen: ImagenSchema.describe("Imagen representativa del concepto central, sin datos privados."),
  alt_text: z.string().describe("Texto alternativo accesible para la imagen principal."),
  afirmaciones: z
    .array(z.object({ texto: z.string(), tipo: z.enum(TIPOS_AFIRMACION) }))
    .describe(
      "Afirmaciones relevantes del texto. conceptual: explicación general; experiencia: algo que el autor hizo (respaldado por que_hice); resultado: resultado o métrica (solo si está en resultados_reales).",
    ),
  incertidumbres: z.array(z.string()).describe("Dudas o faltantes de contexto que el autor debería revisar."),
});

/** Versiones anteriores a la imagen representativa no la tienen: es opcional al leer. */
export type Borrador = Omit<z.infer<typeof BorradorSchema>, "imagen"> & { imagen?: Imagen };

/**
 * Edición manual: la imagen es opcional (contenidos previos a la imagen, carruseles). Si el formato
 * la necesita, lo exige la revisión automática antes de aprobar.
 */
export const BorradorEditableSchema = BorradorSchema.extend({ imagen: ImagenSchema.optional() });

export const FORMATOS = ["TEXT", "TEXT_IMAGE", "CAROUSEL"] as const;
export type Formato = (typeof FORMATOS)[number];
