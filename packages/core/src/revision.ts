import type { Borrador, Brief, Formato } from "@autoria/contracts";

export type Revision = { bloqueantes: string[]; advertencias: string[] };

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

const escaparRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function textoRevisable(b: Borrador): string {
  return [
    b.cuerpo,
    b.media_brief,
    b.alt_text,
    ...b.placas.flatMap((p) => [p.titulo, p.texto]),
    ...(b.imagen
      ? [
          b.imagen.titulo,
          b.imagen.subtitulo,
          b.imagen.destacado,
          ...b.imagen.carriles.flatMap((c) => [c.etiqueta, ...c.pasos]),
          ...b.imagen.columnas.flatMap((c) => [c.titulo, ...c.items]),
        ]
      : []),
    ...b.afirmaciones.map((a) => a.texto),
  ].join("\n");
}

/** Términos de no_mencionar presentes en el borrador (sin distinguir mayúsculas ni acentos). */
export function detectarFugas(borrador: Borrador, noMencionar: string[]): string[] {
  const texto = normalizar(textoRevisable(borrador));
  const hashtags = borrador.hashtags.map((h) => normalizar(h.replace(/^#/, "")));
  return noMencionar.filter((termino) => {
    const t = normalizar(termino.trim());
    if (t.length < 2) return false;
    const enTexto = new RegExp(`(^|[^\\p{L}\\p{N}])${escaparRegex(t)}($|[^\\p{L}\\p{N}])`, "u").test(texto);
    const compacto = t.replace(/[^\p{L}\p{N}]/gu, "");
    const enHashtags = compacto.length >= 3 && hashtags.some((h) => h.includes(compacto));
    return enTexto || enHashtags;
  });
}

const LIMITES = {
  linkedin: { cuerpo: 3000, hashtags: 10 },
  instagram: { cuerpo: 2200, hashtags: 30 },
} as const;

/** Revisión determinística previa a la aprobación humana. Los bloqueantes impiden PENDING_APPROVAL. */
export function revisarBorrador(
  borrador: Borrador,
  contexto: { brief: Brief; canal: "linkedin" | "instagram"; formato: Formato },
): Revision {
  const bloqueantes: string[] = [];
  const advertencias: string[] = [];
  const { brief, canal, formato } = contexto;

  const fugas = detectarFugas(borrador, brief.no_mencionar);
  if (fugas.length) {
    bloqueantes.push(`Menciona términos privados (no_mencionar): ${fugas.join(", ")}. Eliminá toda referencia identificable.`);
  }

  const resultados = borrador.afirmaciones.filter((a) => a.tipo === "resultado");
  if (resultados.length && !brief.resultados_reales) {
    bloqueantes.push(
      `Afirma resultados sin resultados_reales en el aporte: ${resultados.map((r) => `«${r.texto}»`).join("; ")}. Reformulá en tono conceptual.`,
    );
  }

  if (!borrador.cuerpo.trim()) bloqueantes.push("El cuerpo está vacío.");
  const lim = LIMITES[canal];
  if (borrador.cuerpo.length > lim.cuerpo) {
    bloqueantes.push(`El cuerpo tiene ${borrador.cuerpo.length} caracteres; el máximo para ${canal} es ${lim.cuerpo}.`);
  }
  if (borrador.hashtags.length > lim.hashtags) {
    bloqueantes.push(`Tiene ${borrador.hashtags.length} hashtags; el máximo para ${canal} es ${lim.hashtags}.`);
  }
  if (formato === "CAROUSEL" && (borrador.placas.length < 2 || borrador.placas.length > 10)) {
    bloqueantes.push(`Un carrusel necesita entre 2 y 10 placas; tiene ${borrador.placas.length}.`);
  }

  const im = borrador.imagen;
  if (formato === "TEXT_IMAGE" && !im?.titulo.trim()) {
    bloqueantes.push("El formato lleva imagen y falta la imagen representativa (tipo y título).");
  }
  if (im?.titulo.trim()) {
    if (im.tipo === "flujo" && !im.carriles.some((c) => c.pasos.length >= 2)) {
      advertencias.push("La imagen es un flujo sin pasos suficientes: revisala en la vista previa.");
    }
    if (im.tipo === "comparacion" && im.columnas.length !== 2) {
      advertencias.push("La imagen es una comparación y no tiene exactamente dos columnas.");
    }
  }

  for (const inc of borrador.incertidumbres) advertencias.push(`Incertidumbre: ${inc}`);
  return { bloqueantes, advertencias };
}
