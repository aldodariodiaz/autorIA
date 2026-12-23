import { z } from "zod";

/** Variable vacía (VAR=) equivale a no definida. */
const opcional = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === "" ? undefined : v), t.optional());

const EnvSchema = z.object({
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "debe ser una URL postgres://"),
  AUTORIA_API_TOKEN: z.string().min(32, "debe tener al menos 32 caracteres"),
  AUTORIA_TENANT_SLUG: z.string().min(1).default("personal"),
  // Telegram es opcional: sin estas variables, /api/telegram responde 404.
  TELEGRAM_BOT_TOKEN: opcional(z.string().regex(/^\d+:[\w-]{30,}$/, "formato de token de bot inválido")),
  TELEGRAM_WEBHOOK_SECRET: opcional(z.string().regex(/^[A-Za-z0-9_-]{32,256}$/, "32 a 256 caracteres A-Z a-z 0-9 _ -")),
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
  APP_BASE_URL: z.url().default("http://localhost:3470"),
  // Publicación automática (opcional): app de LinkedIn y clave para cifrar tokens.
  LINKEDIN_CLIENT_ID: opcional(z.string().min(5)),
  LINKEDIN_CLIENT_SECRET: opcional(z.string().min(10)),
  // App de Meta (Instagram API con inicio de sesión unificado): ID y secreto de la app de Meta y la
  // configuración de Facebook Login for Business.
  META_APP_ID: opcional(z.string().regex(/^\d{5,}$/, "ID numérico de la app de Meta")),
  META_APP_SECRET: opcional(z.string().min(10)),
  // Cloudflare Access (ADR 0006): con ambas variables, el panel verifica la firma del token de Access y
  // toma el email de ahí. AUD: "Application Audience (AUD) Tag" de la app (varios separados por coma).
  CF_ACCESS_TEAM_DOMAIN: opcional(z.string().regex(/^[a-z0-9-]+\.cloudflareaccess\.com$/, "p. ej. equipo.cloudflareaccess.com")),
  CF_ACCESS_AUD: opcional(z.string().regex(/^[a-f0-9]{64}(,[a-f0-9]{64})*$/, "tag AUD de 64 caracteres hex")),
  META_INSTAGRAM_CONFIG_ID: opcional(z.string().regex(/^\d{5,}$/, "ID numérico de la configuración")),
  AUTORIA_CLAVE_CIFRADO: opcional(
    z.string().refine((s) => Buffer.from(s, "base64").length === 32, "32 bytes en base64 (openssl rand -base64 32)"),
  ),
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
