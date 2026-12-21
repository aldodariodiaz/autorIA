import { BRIEF_VERSION, pareceBrief, parsearBriefTexto, validarBrief } from "@autoria/contracts";
import { registrarAporte, type Db } from "@autoria/db";
import type { ResultadoProceso } from "./procesar.ts";

// Subconjunto del tipo Update de la Bot API que usamos.
export type TelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    from?: { id: number; is_bot?: boolean };
    chat: { id: number; type: string };
    text?: string;
    voice?: unknown;
    audio?: unknown;
    photo?: unknown;
    document?: unknown;
  };
};

export type ClienteTelegram = {
  enviar(chatId: number, texto: string, opciones?: { responderA?: number }): Promise<void>;
};

const API = "https://api.telegram.org";
const LIMITE_MENSAJE = 4000;

export function crearClienteTelegram(token: string, fetchImpl: typeof fetch = fetch): ClienteTelegram & {
  configurarWebhook(url: string, secreto: string): Promise<unknown>;
} {
  async function llamar(metodo: string, cuerpo: unknown): Promise<unknown> {
    const r = await fetchImpl(`${API}/bot${token}/${metodo}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    const json = (await r.json()) as { ok: boolean; description?: string; result?: unknown };
    // Nunca incluir la URL en el error: contiene el token.
    if (!json.ok) throw new Error(`Telegram ${metodo}: ${json.description ?? r.status}`);
    return json.result;
  }
  return {
    async enviar(chatId, texto, opciones = {}) {
      await llamar("sendMessage", {
        chat_id: chatId,
        text: texto.slice(0, LIMITE_MENSAJE),
        link_preview_options: { is_disabled: true },
        ...(opciones.responderA ? { reply_parameters: { message_id: opciones.responderA, allow_sending_without_reply: true } } : {}),
      });
    },
    configurarWebhook(url, secreto) {
      return llamar("setWebhook", {
        url,
        secret_token: secreto,
        allowed_updates: ["message"],
        drop_pending_updates: true,
      });
    },
  };
}

export const AYUDA = `Soy el bot de AutorIA. Mandame:

• Una idea suelta en texto: la convierto en brief y genero borradores para LinkedIn e Instagram.
• Un brief en YAML (empieza con "autoria: 1"), por ejemplo el que arma Claude o ChatGPT con "armá el brief AutorIA".

Nada se publica sin tu aprobación en el panel.`;

const MIN_TEXTO_LIBRE = 20;

export type DepsTelegram = {
  db: Db;
  tenantId: () => Promise<string>;
  usuariosPermitidos: number[];
  telegram: ClienteTelegram;
};

/** Procesa un update de Telegram. Nunca lanza por contenido del usuario: responde por el chat. */
export async function manejarUpdate(update: TelegramUpdate, deps: DepsTelegram): Promise<void> {
  const msg = update.message;
  if (!msg || !msg.from || msg.from.is_bot) return;
  const chatId = msg.chat.id;
  const responder = (texto: string) => deps.telegram.enviar(chatId, texto, { responderA: msg.message_id });

  if (!deps.usuariosPermitidos.includes(msg.from.id)) {
    // Útil para la configuración inicial; no revela nada del sistema.
    await responder(`No estás autorizado. Tu ID de Telegram es ${msg.from.id}.`);
    return;
  }
  if (msg.chat.type !== "private") return;

  const texto = msg.text?.trim();
  if (!texto) {
    await responder(
      msg.voice || msg.audio
        ? "Los audios todavía no están soportados: mandame el texto por ahora."
        : "Por ahora solo proceso texto.",
    );
    return;
  }
  if (texto === "/start" || texto === "/ayuda" || texto === "/help") {
    await responder(AYUDA);
    return;
  }
  if (texto === "/id") {
    await responder(`Tu ID de Telegram es ${msg.from.id}.`);
    return;
  }

  const origen = { canal: "telegram" as const, chatId, messageId: msg.message_id };
  const tenantId = await deps.tenantId();

  if (pareceBrief(texto)) {
    const r = parsearBriefTexto(texto, "telegram");
    if (!r.ok) {
      await responder(`El brief tiene problemas:\n- ${r.problemas.join("\n- ")}\n\nCorregilo y mandalo de nuevo.`);
      return;
    }
    const { item, creado } = await registrarAporte(deps.db, tenantId, r.brief, { origen });
    await responder(
      creado
        ? `Recibido: «${item.titulo}». Genero los borradores y te aviso.`
        : `Ese brief ya estaba registrado: «${item.titulo}».`,
    );
    return;
  }

  if (texto.length < MIN_TEXTO_LIBRE) {
    await responder("Contame un poco más para poder armar un aporte (o mandá /ayuda).");
    return;
  }

  // Texto libre: brief provisorio; el worker lo completa con el extractor IA antes de redactar.
  const primeraLinea = texto.split("\n")[0]!.trim();
  const provisorio = validarBrief({
    autoria: BRIEF_VERSION,
    fuente: "telegram",
    titulo: primeraLinea.length > 120 ? `${primeraLinea.slice(0, 117)}...` : primeraLinea,
    que_hice: texto.slice(0, 8000),
  });
  if (!provisorio.ok) {
    await responder("No pude registrar ese texto. Probá de nuevo o mandá un brief en YAML.");
    return;
  }
  const { creado } = await registrarAporte(deps.db, tenantId, provisorio.brief, {
    textoOriginal: texto,
    requiereExtraccion: true,
    origen,
  });
  await responder(
    creado
      ? "Recibido. Lo estructuro, detecto qué no mencionar y genero los borradores. Te aviso cuando estén."
      : "Ese texto ya estaba registrado.",
  );
}

/** Mensaje de resultado para notificar por Telegram al terminar el procesamiento. */
export function mensajeResultado(r: ResultadoProceso, baseUrl: string): string | null {
  const nombre = (c: string) => (c === "linkedin" ? "LinkedIn" : "Instagram");
  if (r.estado === "READY") {
    const lineas = r.canales
      .filter((c) => c.contentId)
      .map((c) => {
        const estado = c.estado === "CHANGES_REQUESTED" ? "requiere cambios" : "para aprobar";
        return `• ${nombre(c.canal)} (${estado}): ${baseUrl}/contenidos/${c.contentId}`;
      });
    const omitidos = r.canales.filter((c) => c.estado === "OMITIDO").map((c) => `• ${nombre(c.canal)}: ${c.motivo}`);
    return [`Borradores listos: «${r.titulo}»`, ...lineas, ...omitidos].join("\n");
  }
  if (r.estado === "FAILED") return `No pude generar «${r.titulo}»: ${r.error.slice(0, 300)}`;
  return null; // RECEIVED: se reintentará, no molestar.
}
