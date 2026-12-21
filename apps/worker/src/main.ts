import { crearExtractorClaude, crearRedactorClaude } from "@autoria/ai";
import {
  actualizarToken,
  comprobarImagenPublica,
  crearClienteTelegram,
  cuentasARenovar,
  ErrorPublicacion,
  mensajeResultado,
  procesarAporte,
  procesarPublicaciones,
  leyendaInstagram,
  publicarEnInstagram,
  publicarEnLinkedIn,
  renovarTokenInstagram,
  tokenDe,
  tomarCuentasPorVencer,
  urlMediaPublica,
  type Publicador,
  tomarSiguienteAporte,
} from "@autoria/core";
import { crearDb } from "@autoria/db";
import { renderImagen } from "@autoria/media";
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
    AUTORIA_CLAVE_CIFRADO: z.string().optional(),
    LINKEDIN_API_VERSION: z.string().regex(/^\d{6}$/).default("202611"),
    INSTAGRAM_API_VERSION: z.string().regex(/^v\d+\.\d+$/).default("v27.0"),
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

const notificar = async (texto: string) => {
  if (!telegram || !chatRecordatorios) throw new Error("Telegram no configurado");
  await telegram.enviar(chatRecordatorios, texto);
};

let ultimoChequeoCuentas = 0;

/**
 * Instagram descarga las imágenes desde URLs públicas firmadas (placas del carrusel o, si no hay,
 * la imagen representativa). Antes de crear nada se comprueba que la URL responda sin login.
 */
const publicarInstagram: Publicador = async (e) => {
  const clave = env.AUTORIA_CLAVE_CIFRADO!;
  const piezas =
    e.borrador.placas.length >= 2
      ? e.borrador.placas.map((_, i) => String(i))
      : e.borrador.imagen?.titulo.trim()
        ? ["imagen"]
        : [];
  if (!piezas.length) throw new ErrorPublicacion("El contenido no tiene imágenes para Instagram", false);
  const urls = piezas.map((pieza) => urlMediaPublica(baseUrl, { tenantId: e.tenantId, versionId: e.versionId, pieza }, clave));
  await comprobarImagenPublica(urls[0]!);
  return publicarEnInstagram(
    { accessToken: e.accessToken, autor: e.autor, caption: leyendaInstagram(e.borrador), imagenes: urls },
    { version: env.INSTAGRAM_API_VERSION },
  );
};

/** Renueva los tokens de Instagram que vencen en menos de 50 días (ya tienen más de 24 h). */
async function renovarTokens(): Promise<void> {
  const clave = env.AUTORIA_CLAVE_CIFRADO;
  if (!clave) return;
  for (const c of await cuentasARenovar(db, "instagram", new Date(Date.now() + 50 * 86_400_000))) {
    try {
      await actualizarToken(db, c, await renovarTokenInstagram(tokenDe(c, clave)), clave);
      log("token_renovado", { cuentaId: c.id, canal: c.canal });
    } catch (x) {
      log("error_renovacion_token", { cuentaId: c.id, error: x instanceof Error ? x.message : String(x) });
    }
  }
}

/** Publica (o avisa) lo que llegó a su hora y avisa tokens por vencer. */
async function publicar(): Promise<void> {
  await procesarPublicaciones({
    db,
    publicadores: {
      // La imagen se dibuja desde la especificación de la versión aprobada (incluida en su hash).
      linkedin: async (e) =>
        publicarEnLinkedIn({
          ...e,
          imagen: e.borrador.imagen?.titulo.trim()
            ? {
                // Si el dibujo falla todavía no se envió nada: error NO ambiguo (pasa a manual).
                png: await renderImagen(e.borrador.imagen).catch((x: unknown) => {
                  throw new ErrorPublicacion(`No pude dibujar la imagen: ${x instanceof Error ? x.message : String(x)}`, false);
                }),
                altText: e.borrador.alt_text || e.borrador.imagen.titulo,
              }
            : undefined,
          version: env.LINKEDIN_API_VERSION,
        }),
      instagram: publicarInstagram,
    },
    clave: env.AUTORIA_CLAVE_CIFRADO,
    notificar,
    baseUrl,
    log,
  });
  if (Date.now() - ultimoChequeoCuentas > 3_600_000) {
    ultimoChequeoCuentas = Date.now();
    await renovarTokens();
    if (!telegram || !chatRecordatorios) return;
    for (const c of await tomarCuentasPorVencer(db)) {
      await notificar(
        `La conexión con ${c.canal === "linkedin" ? "LinkedIn" : "Instagram"} (${c.nombre}) vence el ${c.expiraEn.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Mendoza" })}. Reconectala en ${baseUrl}/conexiones para que siga publicando sola.`,
      ).catch(() => {});
    }
  }
}

log("worker_iniciado", {
  intervaloMs: env.WORKER_INTERVALO_MS,
  telegram: Boolean(telegram),
  recordatorios: Boolean(telegram && chatRecordatorios),
  publicacionAutomatica: Boolean(env.AUTORIA_CLAVE_CIFRADO),
});
while (!control.signal.aborted) {
  try {
    await publicar();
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
