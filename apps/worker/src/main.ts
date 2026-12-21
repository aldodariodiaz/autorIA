import { crearRedactorClaude } from "@autoria/ai";
import { procesarAporte, tomarSiguienteAporte } from "@autoria/core";
import { crearDb } from "@autoria/db";
import { setTimeout as esperar } from "node:timers/promises";
import { z } from "zod";

const env = z
  .object({
    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//),
    WORKER_INTERVALO_MS: z.coerce.number().int().min(500).default(5000),
    ANTHROPIC_API_KEY: z.string().optional(),
    ANTHROPIC_AUTH_TOKEN: z.string().optional(),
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
const control = new AbortController();

for (const senal of ["SIGINT", "SIGTERM"] as const) {
  process.on(senal, () => {
    log("apagando", { senal });
    control.abort();
  });
}

log("worker_iniciado", { intervaloMs: env.WORKER_INTERVALO_MS });
while (!control.signal.aborted) {
  try {
    const item = await tomarSiguienteAporte(db);
    if (!item) {
      await esperar(env.WORKER_INTERVALO_MS, undefined, { signal: control.signal }).catch(() => {});
      continue;
    }
    log("aporte_tomado", { itemId: item.id, intento: item.intentos });
    const inicio = Date.now();
    const r = await procesarAporte(db, redactor, item);
    log("aporte_procesado", {
      itemId: r.itemId,
      estado: r.estado,
      ms: Date.now() - inicio,
      canales: r.canales.map((c) => ({ canal: c.canal, estado: c.estado, bloqueantes: c.revision?.bloqueantes.length ?? 0 })),
      ...("error" in r ? { error: r.error } : {}),
    });
  } catch (e) {
    log("error_worker", { error: e instanceof Error ? e.message : String(e) });
    await esperar(env.WORKER_INTERVALO_MS, undefined, { signal: control.signal }).catch(() => {});
  }
}
await pool.end();
log("worker_detenido");
