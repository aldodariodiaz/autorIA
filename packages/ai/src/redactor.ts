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

/** Tokens consumidos por una llamada a la IA (para medir costo por tenant). */
export type UsoIA = {
  operacion: "redactar" | "extraer" | "disenar";
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
  tokensCacheLectura: number;
  tokensCacheEscritura: number;
};

/** Contexto opcional de una llamada: alUsar recibe el consumo apenas llega la respuesta, aunque después falle. */
export type ContextoIA = { alUsar?: (uso: UsoIA) => void };

type UsageApi = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

export function usoDe(operacion: UsoIA["operacion"], r: { model: string; usage: UsageApi }): UsoIA {
  return {
    operacion,
    modelo: r.model,
    tokensEntrada: r.usage.input_tokens,
    tokensSalida: r.usage.output_tokens,
    tokensCacheLectura: r.usage.cache_read_input_tokens ?? 0,
    tokensCacheEscritura: r.usage.cache_creation_input_tokens ?? 0,
  };
}

/** Puerto de redacción: el dominio no depende de un proveedor concreto. */
export interface Redactor {
  redactar(entrada: EntradaRedaccion, ctx?: ContextoIA): Promise<ResultadoRedaccion>;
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
