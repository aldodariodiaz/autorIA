import { and, asc, eq } from "drizzle-orm";
import type { Db } from "./client.ts";
import { memberships, tenants, users } from "./schema.ts";

export type Membresia = { tenantId: string; userId: string; rol: "OWNER" | "EDITOR" | "VIEWER" };

/**
 * Tenant de una persona según su email (el que informa Cloudflare Access).
 * Solo cuentan usuario y tenant activos. Si tiene varias membresías, la más antigua.
 * Devuelve null si no tiene acceso.
 */
export async function membresiaDeEmail(db: Db, email: string): Promise<Membresia | null> {
  const [m] = await db
    .select({ tenantId: memberships.tenantId, userId: memberships.userId, rol: memberships.rol })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(and(eq(users.email, email.trim().toLowerCase()), eq(users.estado, "ACTIVE"), eq(tenants.estado, "ACTIVE")))
    .orderBy(asc(memberships.createdAt))
    .limit(1);
  return m ?? null;
}
