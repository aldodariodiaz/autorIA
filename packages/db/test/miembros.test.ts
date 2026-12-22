import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearDb } from "../src/client.ts";
import { membresiaDeEmail } from "../src/miembros.ts";
import { memberships, tenants, users } from "../src/schema.ts";

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

let tenantA: string;
let tenantB: string;

beforeEach(async () => {
  await db.execute(sql`TRUNCATE tenants, users CASCADE`);
  const [a, b] = await db
    .insert(tenants)
    .values([
      { slug: "a", nombre: "A" },
      { slug: "b", nombre: "B" },
    ])
    .returning();
  tenantA = a!.id;
  tenantB = b!.id;
  const [ana, beto] = await db
    .insert(users)
    .values([{ email: "ana@ejemplo.com" }, { email: "beto@ejemplo.com" }])
    .returning();
  await db.insert(memberships).values([
    { tenantId: tenantA, userId: ana!.id, rol: "OWNER" },
    { tenantId: tenantB, userId: beto!.id, rol: "OWNER" },
  ]);
});

describe("membresiaDeEmail", () => {
  it("cada email resuelve a su propio tenant, sin importar mayúsculas", async () => {
    expect((await membresiaDeEmail(db, "ana@ejemplo.com"))?.tenantId).toBe(tenantA);
    expect((await membresiaDeEmail(db, " Beto@Ejemplo.com "))?.tenantId).toBe(tenantB);
  });

  it("un email sin membresía no tiene acceso", async () => {
    await db.insert(users).values({ email: "suelto@ejemplo.com" });
    expect(await membresiaDeEmail(db, "suelto@ejemplo.com")).toBeNull();
    expect(await membresiaDeEmail(db, "nadie@ejemplo.com")).toBeNull();
  });

  it("usuario o tenant desactivado no tiene acceso", async () => {
    await db.update(users).set({ estado: "DISABLED" }).where(sql`email = 'ana@ejemplo.com'`);
    expect(await membresiaDeEmail(db, "ana@ejemplo.com")).toBeNull();
    await db.update(tenants).set({ estado: "DISABLED" }).where(sql`slug = 'b'`);
    expect(await membresiaDeEmail(db, "beto@ejemplo.com")).toBeNull();
  });
});
