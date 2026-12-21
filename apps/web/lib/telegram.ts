import { createHash, timingSafeEqual } from "node:crypto";
import { manejarUpdate, type DepsTelegram, type TelegramUpdate } from "@autoria/core";

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Webhook de Telegram. Valida el header secreto y responde 200 siempre que el secreto sea válido
 * (Telegram reintenta ante cualquier otro código), aunque el procesamiento falle.
 */
export async function recibirTelegram(
  req: Request,
  opciones: { secreto: string; deps: DepsTelegram; log?: (e: unknown) => void },
): Promise<Response> {
  const recibido = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!timingSafeEqual(digest(recibido), digest(opciones.secreto))) {
    return Response.json({ error: "no_autorizado" }, { status: 401 });
  }
  let update: TelegramUpdate;
  try {
    update = (await req.json()) as TelegramUpdate;
  } catch {
    return Response.json({ ok: true });
  }
  try {
    await manejarUpdate(update, opciones.deps);
  } catch (e) {
    (opciones.log ?? console.error)(e);
  }
  return Response.json({ ok: true });
}
