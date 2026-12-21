import type { Borrador, Brief, Formato } from "@autoria/contracts";

export type PerfilRedaccion = {
  nombre: string;
  canal: "linkedin" | "instagram";
  voz: string;
  audiencia: string;
  objetivos: string[];
  restricciones: string[];
  /** Identidad visual del canal (paleta, tipografía, estilo) para media_brief. */
  brandKit?: { identidadVisual?: string };
};

export type EntradaRedaccion = {
  brief: Brief;
  perfil: PerfilRedaccion;
  formato: Formato;
  /** Correcciones de una revisión anterior (p. ej. fugas de términos privados). */
  correcciones?: string[];
};

export type ResultadoRedaccion = {
  borrador: Borrador;
  modelo: string;
  promptVersion: string;
};

/** Puerto de redacción: el dominio no depende de un proveedor concreto. */
export interface Redactor {
  redactar(entrada: EntradaRedaccion): Promise<ResultadoRedaccion>;
}

/** Error recuperable: el aporte puede reintentarse. */
export class ErrorRedaccion extends Error {
  readonly recuperable: boolean;

  constructor(message: string, recuperable = true) {
    super(message);
    this.name = "ErrorRedaccion";
    this.recuperable = recuperable;
  }
}
