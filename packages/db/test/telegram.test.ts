import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearDb } from "../src/client.ts";
import { tenants } from "../src/schema.ts";
import { canjearCodigoTelegram, chatsDeTenant, crearCodigoTelegram, desvincularChat, tenantDeChat } from "../src/telegram.ts";

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

let a: string;
let b: string;
const chat = { chatId: 123456789, nombre: "@ana" };

beforeEach(async () => {
  await db.execute(sql`TRUNCATE tenants, users CASCADE`);
  const [ta, tb] = await db.insert(tenants).values([{ slug: "a", nombre: "Tenant A" }, { slug: "b", nombre: "Tenant B" }]).returning();
  a = ta!.id;
  b = tb!.id;
});

describe("vinculación de Telegram", () => {
  it("un código válido vincula el chat a su tenant y no se puede reusar", async () => {
    const codigo = await crearCodigoTelegram(db, a, null);
    expect(codigo).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(await canjearCodigoTelegram(db, codigo, chat)).toEqual({ tenantId: a, tenantNombre: "Tenant A" });
    expect(await tenantDeChat(db, chat.chatId)).toBe(a);
    expect(await canjearCodigoTelegram(db, codigo, { chatId: 999, nombre: "" })).toBeNull();
    expect(await tenantDeChat(db, 999)).toBeNull();
  });

  it("un código vencido o inventado no vincula", async () => {
    const hace = new Date(Date.now() - 20 * 60_000);
    const viejo = await crearCodigoTelegram(db, a, null, hace);
    expect(await canjearCodigoTelegram(db, viejo, chat)).toBeNull();
    expect(await canjearCodigoTelegram(db, "inventado-inventado-1234", chat)).toBeNull();
    expect(await tenantDeChat(db, chat.chatId)).toBeNull();
  });

  it("revincular un chat con un código de otro tenant lo mueve a ese tenant", async () => {
    await canjearCodigoTelegram(db, await crearCodigoTelegram(db, a, null), chat);
    await canjearCodigoTelegram(db, await crearCodigoTelegram(db, b, null), chat);
    expect(await tenantDeChat(db, chat.chatId)).toBe(b);
    expect(await chatsDeTenant(db, a)).toHaveLength(0);
    expect(await chatsDeTenant(db, b)).toHaveLength(1);
  });

  it("un tenant no puede desvincular el chat de otro; un tenant desactivado no recibe aportes", async () => {
    await canjearCodigoTelegram(db, await crearCodigoTelegram(db, a, null), chat);
    const [c] = await chatsDeTenant(db, a);
    expect(await desvincularChat(db, b, c!.id)).toBe(false);
    await db.update(tenants).set({ estado: "DISABLED" }).where(sql`slug = 'a'`);
    expect(await tenantDeChat(db, chat.chatId)).toBeNull();
    expect(await desvincularChat(db, a, c!.id)).toBe(true);
  });
});
