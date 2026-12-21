import { crearExtractorClaude, crearRedactorClaude } from "@autoria/ai";
import {
  crearClienteTelegram,
  liberarRecordatorio,
  mensajeResultado,
  mensajesRecordatorio,
  obtenerContenido,
  procesarAporte,
  tomarRecordatorios,
  tomarSiguienteAporte,
  verificarAutorizacion,
} from "@autoria/core";
import { crearDb } from "@autoria/db";
import { setTimeout as esperar } from "node:timers/promises";
import { z } from "zod";

const env = z
  .object({
    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//),
    WORKER_INTERVALO_MS: z.coerce.number().int().min(500).default(5000),
    ANTHROPIC_API_KEY: z.string().optional(),
    ANTHROPIC_AUTH_TOKEN: z.string().optional(),
    APP_BASE_URL: z.url().default("http://localhost:3470"),
    TELEGRAM_BOT_TOKEN: z.string().optional(),
    // Destino de los recordatorios de publicación: el primer usuario autorizado (chat privado).
    TELEGRAM_ALLOWED_USER_IDS: z
      .string()
      .default("")
      .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean).map(Number))
      .pipe(z.array(z.number().int().positive())),
  })
  .refine((e) => Boolean(e.ANTHROPIC_API_KEY || e.ANTHROPIC_AUTH_TOKEN), {
    message: "Falta ANTHROPIC_API_KEY (o ANTHROPIC_AUTH_TOKEN): el worker no arranca sin credenciales de IA.",
  })
  .parse(process.env);

// Logs estructurados: nunca incluir el contenido del brief (es privado).
const log = (evento: string, datos: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ ts: new Date().toISOString(), evento, ...datos }));

const { db, pool } = crearDb(env.DATABASE_URL);
const redactor = crearRedactorClaude();
const extractor = crearExtractorClaude();
const telegram = env.TELEGRAM_BOT_TOKEN ? crearClienteTelegram(env.TELEGRAM_BOT_TOKEN) : null;
const baseUrl = env.APP_BASE_URL.replace(/\/$/, "");
const control = new AbortController();

for (const senal of ["SIGINT", "SIGTERM"] as const) {
  process.on(senal, () => {
    log("apagando", { senal });
    control.abort();
  });
}

const chatRecordatorios = env.TELEGRAM_ALLOWED_USER_IDS[0];

/** Avisa por Telegram las publicaciones que llegaron a su hora. Sin Telegram, no hace nada. */
async function recordar(): Promise<void> {
  if (!telegram || !chatRecordatorios) return;
  for (const p of await tomarRecordatorios(db)) {
    try {
      if (!(await verificarAutorizacion(db, p))) {
        log("publicacion_cancelada", { publicacionId: p.id, motivo: "aprobacion_no_vigente" });
        await telegram.enviar(
          chatRecordatorios,
          `Cancelé una publicación programada porque su aprobación ya no está vigente: ${baseUrl}/contenidos/${p.contentId}`,
        );
        continue;
      }
      const d = await obtenerContenido(db, p.tenantId, p.contentId);
      const version = d?.versiones.find((v) => v.id === p.versionId);
      if (!d || !version) throw new Error("contenido o versión inexistente");
      const [aviso, texto] = mensajesRecordatorio(p, d.aporte.titulo, version.borrador, baseUrl);
      await telegram.enviar(chatRecordatorios, aviso);
      await telegram.enviar(chatRecordatorios, texto);
      log("recordatorio_enviado", { publicacionId: p.id, canal: p.canal });
    } catch (e) {
      await liberarRecordatorio(db, p);
      log("error_recordatorio", { publicacionId: p.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
}

log("worker_iniciado", {
  intervaloMs: env.WORKER_INTERVALO_MS,
  telegram: Boolean(telegram),
  recordatorios: Boolean(telegram && chatRecordatorios),
});
while (!control.signal.aborted) {
  try {
    await recordar();
    const item = await tomarSiguienteAporte(db);
    if (!item) {
      await esperar(env.WORKER_INTERVALO_MS, undefined, { signal: control.signal }).catch(() => {});
      continue;
    }
    log("aporte_tomado", { itemId: item.id, intento: item.intentos, extraccion: item.requiereExtraccion });
    const inicio = Date.now();
    const r = await procesarAporte(db, redactor, item, { extractor });
    log("aporte_procesado", {
      itemId: r.itemId,
      estado: r.estado,
      ms: Date.now() - inicio,
      canales: r.canales.map((c) => ({ canal: c.canal, estado: c.estado, bloqueantes: c.revision?.bloqueantes.length ?? 0 })),
      ...("error" in r ? { error: r.error } : {}),
    });

    const aviso = mensajeResultado(r, baseUrl);
    if (telegram && aviso && item.origen?.canal === "telegram") {
      await telegram
        .enviar(item.origen.chatId, aviso, { responderA: item.origen.messageId })
        .catch((e) => log("error_notificacion", { itemId: r.itemId, error: e instanceof Error ? e.message : String(e) }));
    }
  } catch (e) {
    log("error_worker", { error: e instanceof Error ? e.message : String(e) });
    await esperar(env.WORKER_INTERVALO_MS, undefined, { signal: control.signal }).catch(() => {});
  }
}
await pool.end();
log("worker_detenido");
