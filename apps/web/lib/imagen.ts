import type { Imagen } from "@autoria/contracts";

// Formato de texto editable para la imagen: una línea por carril o columna.
//   carriles:  "Personas: Navegador / Control de acceso / Panel"
//   columnas:  "Puerto abierto: El router acepta conexiones; La IP queda expuesta"

export const carrilesATexto = (im?: Imagen) =>
  (im?.carriles ?? []).map((c) => `${c.etiqueta ? `${c.etiqueta}: ` : ""}${c.pasos.join(" / ")}`).join("\n");
export const columnasATexto = (im?: Imagen) =>
  (im?.columnas ?? []).map((c) => `${c.titulo}: ${c.items.join("; ")}`).join("\n");

const lineas = (s: string) =>
  s
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

function separar(linea: string): [string, string] {
  const i = linea.indexOf(":");
  return i < 0 ? ["", linea] : [linea.slice(0, i).trim(), linea.slice(i + 1).trim()];
}

export function carrilesDesdeTexto(s: string): Imagen["carriles"] {
  return lineas(s).map((l) => {
    const [etiqueta, resto] = separar(l);
    return { etiqueta, pasos: resto.split("/").map((p) => p.trim()).filter(Boolean) };
  });
}

export function columnasDesdeTexto(s: string): Imagen["columnas"] {
  return lineas(s).map((l) => {
    const [titulo, resto] = separar(l);
    return { titulo, items: resto.split(";").map((p) => p.trim()).filter(Boolean) };
  });
}
