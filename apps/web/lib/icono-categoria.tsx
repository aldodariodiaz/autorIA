import type { Categoria } from "@autoria/contracts";
import { ESTILO_CATEGORIA } from "@autoria/media";

/** Tema de color de la categoría (el mismo de las imágenes); sin categoría, claro. */
export const temaCategoria = (c: Categoria | null) => (c ? ESTILO_CATEGORIA[c].tema : "hueso");

/** Ícono lineal de la categoría (mismo trazo que en las imágenes). */
export function IconoCategoria({ categoria, lado = 26 }: { categoria: Categoria | null; lado?: number }) {
  if (!categoria) return null;
  return (
    <svg width={lado} height={lado} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">
      {ESTILO_CATEGORIA[categoria].icono.split(" M").map((d, i) => (
        <path key={i} d={i === 0 ? d : `M${d}`} />
      ))}
    </svg>
  );
}
