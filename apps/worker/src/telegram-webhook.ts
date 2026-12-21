// Registra el webhook del bot en Telegram: APP_BASE_URL/api/telegram con el secreto.
import { crearClienteTelegram } from "@autoria/core";
import { z } from "zod";

const env = z
  .object({
    APP_BASE_URL: z.url().refine((u) => u.startsWith("https://"), "Telegram exige https"),
    TELEGRAM_BOT_TOKEN: z.string().min(30),
    TELEGRAM_WEBHOOK_SECRET: z.string().min(32),
  })
  .parse(process.env);

const url = `${env.APP_BASE_URL.replace(/\/$/, "")}/api/telegram`;
await crearClienteTelegram(env.TELEGRAM_BOT_TOKEN).configurarWebhook(url, env.TELEGRAM_WEBHOOK_SECRET);
console.log(`Webhook configurado en ${url}`);
