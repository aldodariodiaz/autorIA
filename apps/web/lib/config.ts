import { z } from "zod";

const EnvSchema = z.object({
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "debe ser una URL postgres://"),
  AUTORIA_API_TOKEN: z.string().min(32, "debe tener al menos 32 caracteres"),
  AUTORIA_TENANT_SLUG: z.string().min(1).default("personal"),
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
