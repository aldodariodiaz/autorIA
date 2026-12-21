import type { DepsTelegram } from "@autoria/core";
import { describe, expect, it } from "vitest";
import { config } from "../lib/config";
import { recibirTelegram } from "../lib/telegram";

const SECRETO = "s".repeat(40);
const enviados: string[] = [];
const deps = {
  db: {} as DepsTelegram["db"],
  tenantId: async () => {
    throw new Error("falla interna");
  },
  usuariosPermitidos: [1],
  telegram: {
    async enviar(_c: number, t: string) {
      enviados.push(t);
    },
  },
} satisfies DepsTelegram;

const req = (secreto: string | null, cuerpo: unknown) =>
  new Request("http://localhost/api/telegram", {
    method: "POST",
    headers: { "content-type": "application/json", ...(secreto ? { "x-telegram-bot-api-secret-token": secreto } : {}) },
    body: JSON.stringify(cuerpo),
  });

describe("webhook de Telegram", () => {
  it("rechaza sin secreto o con secreto incorrecto", async () => {
    expect((await recibirTelegram(req(null, {}), { secreto: SECRETO, deps })).status).toBe(401);
    expect((await recibirTelegram(req("otro", {}), { secreto: SECRETO, deps })).status).toBe(401);
  });

  it("responde 200 aunque el procesamiento falle (Telegram no debe reintentar)", async () => {
    const errores: unknown[] = [];
    const update = { update_id: 1, message: { message_id: 1, from: { id: 1 }, chat: { id: 1, type: "private" }, text: "Una idea suficientemente larga." } };
    const r = await recibirTelegram(req(SECRETO, update), { secreto: SECRETO, deps, log: (e) => errores.push(e) });
    expect(r.status).toBe(200);
    expect(errores).toHaveLength(1);
  });
});

describe("config de Telegram", () => {
  const base = { DATABASE_URL: "postgres://x", AUTORIA_API_TOKEN: "t".repeat(40) };
  it("es opcional y parsea la lista de usuarios permitidos", () => {
    expect(config(base).TELEGRAM_ALLOWED_USER_IDS).toEqual([]);
    expect(config({ ...base, TELEGRAM_ALLOWED_USER_IDS: "123, 456" }).TELEGRAM_ALLOWED_USER_IDS).toEqual([123, 456]);
  });
  it("trata variables vacías (VAR=) como no configuradas", () => {
    const c = config({ ...base, TELEGRAM_BOT_TOKEN: "", TELEGRAM_WEBHOOK_SECRET: "", TELEGRAM_ALLOWED_USER_IDS: "" });
    expect(c.TELEGRAM_BOT_TOKEN).toBeUndefined();
    expect(c.TELEGRAM_WEBHOOK_SECRET).toBeUndefined();
  });

  it("rechaza IDs inválidos y secretos cortos", () => {
    expect(() => config({ ...base, TELEGRAM_ALLOWED_USER_IDS: "abc" })).toThrow();
    expect(() => config({ ...base, TELEGRAM_WEBHOOK_SECRET: "corto" })).toThrow(/TELEGRAM_WEBHOOK_SECRET/);
  });
});
