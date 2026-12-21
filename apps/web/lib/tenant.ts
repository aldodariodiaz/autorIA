import { tenants, type Db } from "@autoria/db";
import { eq } from "drizzle-orm";

const cache = new Map<string, string>();

/** v0: un único tenant resuelto por slug. En SaaS se resolverá desde la sesión o el token. */
export async function resolverTenantId(db: Db, slug: string): Promise<string> {
  const enCache = cache.get(slug);
  if (enCache) return enCache;
  const [t] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, slug));
  if (!t) throw new Error(`No existe el tenant «${slug}»: ejecutá pnpm db:seed`);
  cache.set(slug, t.id);
  return t.id;
}
