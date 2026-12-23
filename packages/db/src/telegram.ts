import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import type { Db } from "./client.ts";
import { telegramChats, telegramCodigos, tenants, type TelegramChat } from "./schema.ts";

export const MINUTOS_CODIGO_TELEGRAM = 15;
const hash = (codigo: string) => createHash("sha256").update(codigo).digest("hex");

/** Crea un código de vinculación de un solo uso para /start (se guarda solo su hash). */
export async function crearCodigoTelegram(db: Db, tenantId: string, userId: string | null, ahora = new Date()): Promise<string> {
  const codigo = randomBytes(18).toString("base64url"); // 24 caracteres válidos para ?start=
  await db.insert(telegramCodigos).values({
    hash: hash(codigo),
    tenantId,
    userId,
    expiraEn: new Date(ahora.getTime() + MINUTOS_CODIGO_TELEGRAM * 60_000),
  });
  return codigo;
}

/**
 * Canjea un código: vincula el chat al tenant del código (si ya estaba vinculado a otro, pasa a este)
 * y marca el código como usado. null si no existe, venció o ya se usó.
 */
export async function canjearCodigoTelegram(
  db: Db,
  codigo: string,
  chat: { chatId: number; nombre: string },
  ahora = new Date(),
): Promise<{ tenantId: string; tenantNombre: string } | null> {
  return db.transaction(async (tx) => {
    const [c] = await tx
      .update(telegramCodigos)
      .set({ usadoEn: ahora })
      .where(and(eq(telegramCodigos.hash, hash(codigo)), isNull(telegramCodigos.usadoEn), gt(telegramCodigos.expiraEn, ahora)))
      .returning();
    if (!c) return null;
    await tx
      .insert(telegramChats)
      .values({ tenantId: c.tenantId, userId: c.userId, chatId: chat.chatId, nombre: chat.nombre })
      .onConflictDoUpdate({
        target: telegramChats.chatId,
        set: { tenantId: c.tenantId, userId: c.userId, nombre: chat.nombre },
      });
    const [t] = await tx.select({ nombre: tenants.nombre }).from(tenants).where(eq(tenants.id, c.tenantId));
    return { tenantId: c.tenantId, tenantNombre: t?.nombre ?? "" };
  });
}

/** Tenant activo al que está vinculado un chat, o null. */
export async function tenantDeChat(db: Db, chatId: number): Promise<string | null> {
  const [r] = await db
    .select({ tenantId: telegramChats.tenantId })
    .from(telegramChats)
    .innerJoin(tenants, eq(tenants.id, telegramChats.tenantId))
    .where(and(eq(telegramChats.chatId, chatId), eq(tenants.estado, "ACTIVE")));
  return r?.tenantId ?? null;
}

export async function chatsDeTenant(db: Db, tenantId: string): Promise<TelegramChat[]> {
  return db.select().from(telegramChats).where(eq(telegramChats.tenantId, tenantId)).orderBy(asc(telegramChats.createdAt));
}

export async function desvincularChat(db: Db, tenantId: string, id: string): Promise<boolean> {
  const r = await db
    .delete(telegramChats)
    .where(and(eq(telegramChats.tenantId, tenantId), eq(telegramChats.id, id)))
    .returning({ id: telegramChats.id });
  return r.length > 0;
}
