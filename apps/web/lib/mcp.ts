import { BRIEF_VERSION, BriefCamposSchema, validarBrief } from "@autoria/contracts";
import { listarAportes, registrarAporte, type Db } from "@autoria/db";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { tokenValido } from "./auth";
import type { Deps } from "./contributions";

const INSTRUCCIONES = `AutorIA convierte aportes profesionales en borradores para LinkedIn e Instagram que el usuario revisa y aprueba.
Usá autoria_enviar_aporte cuando el usuario pida mandar algo a AutorIA. Armá el brief a partir del contexto de la conversación:
- Distinguí lo que pasó de verdad (resultados_reales) de opiniones o hipótesis; si no hay resultados verificables, omití ese campo.
- Listá en no_mencionar todo cliente, empleador, producto propio, persona o dato identificable del contexto.
- No inventes métricas ni experiencias. Si falta contexto, preguntale al usuario antes de enviar.
Antes de enviar, mostrale al usuario el brief resumido. Enviar no publica nada: solo genera borradores pendientes de aprobación.`;

function texto(t: string) {
  return { content: [{ type: "text" as const, text: t }] };
}

export function crearServidorMcp(deps: Deps): McpServer {
  const server = new McpServer({ name: "autoria", version: "0.1.0" }, { instructions: INSTRUCCIONES });

  server.registerTool(
    "autoria_enviar_aporte",
    {
      title: "Enviar aporte a AutorIA",
      description:
        "Registra un brief de aporte (conocimiento real del usuario) para generar borradores editoriales. No publica: todo requiere aprobación humana.",
      inputSchema: BriefCamposSchema.shape,
      annotations: { idempotentHint: true, destructiveHint: false, openWorldHint: false },
    },
    async (campos) => {
      const r = validarBrief({ autoria: BRIEF_VERSION, ...campos });
      if (!r.ok) return { ...texto(`Brief inválido:\n- ${r.problemas.join("\n- ")}`), isError: true };
      const { item, creado } = await registrarAporte(deps.db, await deps.tenantId(), r.brief);
      return texto(
        creado
          ? `Aporte registrado: «${item.titulo}» (id ${item.id}). Queda pendiente de generación y aprobación.`
          : `Ese aporte ya estaba registrado: «${item.titulo}» (id ${item.id}).`,
      );
    },
  );

  server.registerTool(
    "autoria_listar_aportes",
    {
      title: "Listar aportes recientes",
      description: "Lista los aportes recientes (título, fuente, estado) para evitar enviar duplicados.",
      inputSchema: { limite: z.number().int().min(1).max(50).default(10) },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ limite }) => {
      const items = await listarAportes(deps.db, await deps.tenantId(), { limite });
      if (items.length === 0) return texto("No hay aportes todavía.");
      return texto(
        items.map((i) => `- ${i.titulo} · ${i.fuente} · ${i.estado} · ${i.recibidoEn.toISOString()}`).join("\n"),
      );
    },
  );

  return server;
}

/** Endpoint MCP sin estado (Streamable HTTP): un servidor por request, autenticado por Bearer token. */
export async function manejarMcp(req: Request, deps: Deps): Promise<Response> {
  if (!tokenValido(req.headers.get("authorization"), deps.token)) {
    return Response.json({ error: "no_autorizado" }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }
  const server = crearServidorMcp(deps);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    // Con enableJsonResponse la respuesta ya está completa al resolver handleRequest.
    await server.close();
  }
}
