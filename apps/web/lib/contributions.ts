import { parsearBriefTexto, validarBrief, type BriefResult } from "@autoria/contracts";
import { registrarAporte, type Db } from "@autoria/db";
import { tokenValido } from "./auth";

export const MAX_BYTES = 64 * 1024;

export type Deps = { db: Db; tenantId: () => Promise<string>; token: string };

const json = (status: number, body: unknown) => Response.json(body, { status });

/**
 * POST /api/contributions — recibe un brief (JSON, o YAML/texto con `autoria: 1`).
 * Responde 201 si lo crea, 200 si ya existía (idempotente por hash del brief).
 */
export async function recibirAporte(req: Request, deps: Deps): Promise<Response> {
  if (!tokenValido(req.headers.get("authorization"), deps.token)) {
    return json(401, { error: "no_autorizado" });
  }

  const crudo = await req.text();
  if (Buffer.byteLength(crudo, "utf8") > MAX_BYTES) return json(413, { error: "demasiado_grande" });

  const tipo = req.headers.get("content-type") ?? "";
  let resultado: BriefResult;
  if (tipo.includes("application/json")) {
    let cuerpo: unknown;
    try {
      cuerpo = JSON.parse(crudo);
    } catch {
      return json(400, { error: "json_invalido" });
    }
    if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) {
      return json(422, { error: "brief_invalido", problemas: ["El cuerpo debe ser un objeto brief."] });
    }
    resultado = validarBrief({ fuente: "otro", ...cuerpo });
  } else {
    resultado = parsearBriefTexto(crudo, "otro");
  }
  if (!resultado.ok) return json(422, { error: "brief_invalido", problemas: resultado.problemas });

  const { item, creado } = await registrarAporte(deps.db, await deps.tenantId(), resultado.brief);
  return json(creado ? 201 : 200, { id: item.id, titulo: item.titulo, estado: item.estado, creado });
}
