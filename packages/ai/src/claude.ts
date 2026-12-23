import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { BorradorSchema } from "@autoria/contracts";
import { mensajeRedactor, PROMPT_REDACTOR_VERSION, SYSTEM_REDACTOR } from "./prompts.ts";
import { ErrorRedaccion, usoDe, type ContextoIA, type EntradaRedaccion, type Redactor, type ResultadoRedaccion } from "./redactor.ts";

export const MODELO_REDACTOR = "claude-opus-5-5";

export function crearRedactorClaude(opciones: { client?: Anthropic; modelo?: string } = {}): Redactor {
  const client = opciones.client ?? new Anthropic();
  const modelo = opciones.modelo ?? MODELO_REDACTOR;

  return {
    async redactar(entrada: EntradaRedaccion, ctx?: ContextoIA): Promise<ResultadoRedaccion> {
      let respuesta;
      try {
        respuesta = await client.beta.messages.parse({
          model: modelo,
          max_tokens: 16000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system: [{ type: "text", text: SYSTEM_REDACTOR, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: mensajeRedactor(entrada) }],
          output_config: { effort: "high", format: betaZodOutputFormat(BorradorSchema) },
        });
      } catch (e) {
        if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
          throw new ErrorRedaccion(`Credenciales de Anthropic inválidas: ${e.message}`, false);
        }
        if (e instanceof Anthropic.BadRequestError) {
          throw new ErrorRedaccion(`Solicitud rechazada por la API: ${e.message}`, false);
        }
        if (e instanceof Anthropic.APIError) throw new ErrorRedaccion(`Error de API ${e.status}: ${e.message}`);
        throw e;
      }
      ctx?.alUsar?.(usoDe("redactar", respuesta));

      if (respuesta.stop_reason === "refusal") {
        throw new ErrorRedaccion(`El modelo rechazó la redacción (${respuesta.stop_details?.category ?? "sin categoría"})`);
      }
      if (respuesta.stop_reason === "max_tokens") throw new ErrorRedaccion("Respuesta truncada por max_tokens");
      if (!respuesta.parsed_output) throw new ErrorRedaccion("La salida no cumple el esquema del borrador");

      return { borrador: respuesta.parsed_output, modelo: respuesta.model, promptVersion: PROMPT_REDACTOR_VERSION };
    },
  };
}
