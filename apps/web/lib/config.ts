import { z } from "zod";

const EnvSchema = z.object({
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "debe ser una URL postgres://"),
  AUTORIA_API_TOKEN: z.string().min(32, "debe tener al menos 32 caracteres"),
  AUTORIA_TENANT_SLUG: z.string().min(1).default("personal"),
  // Telegram es opcional: sin estas variables, /api/telegram responde 404.
  TELEGRAM_BOT_TOKEN: z.string().regex(/^\d+:[\w-]{30,}$/, "formato de token de bot inválido").optional(),
  TELEGRAM_WEBHOOK_SECRET: z
    .string()
    .regex(/^[A-Za-z0-9_-]{32,256}$/, "32 a 256 caracteres A-Z a-z 0-9 _ -")
    .optional(),
  TELEGRAM_ALLOWED_USER_IDS: z
    .string()
    .default("")
    .transform((s) =>
      s
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
        .map(Number),
    )
    .pipe(z.array(z.number().int().positive())),
});

export type Config = z.infer<typeof EnvSchema>;

let cache: Config | undefined;

/** Config validada. Lanza con el detalle de las variables inválidas (sin sus valores). */
export function config(env: Record<string, string | undefined> = process.env): Config {
  if (cache && env === process.env) return cache;
  const r = EnvSchema.safeParse(env);
  if (!r.success) {
    const detalle = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Configuración inválida: ${detalle}`);
  }
  if (env === process.env) cache = r.data;
  return r.data;
}
