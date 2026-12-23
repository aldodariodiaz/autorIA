import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearDb } from "../src/client.ts";
import { inicioMesAr, registrarConsumoIa, resumenUso } from "../src/consumo.ts";
import { tenants } from "../src/schema.ts";

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

const uso = { operacion: "redactar" as const, modelo: "m", tokensEntrada: 100, tokensSalida: 50, tokensCacheLectura: 10, tokensCacheEscritura: 5 };
let a: string;
let b: string;

beforeEach(async () => {
  await db.execute(sql`TRUNCATE tenants, users CASCADE`);
  const [ta, tb] = await db.insert(tenants).values([{ slug: "a", nombre: "A" }, { slug: "b", nombre: "B" }]).returning();
  a = ta!.id;
  b = tb!.id;
});

describe("inicioMesAr", () => {
  it("usa la hora de Argentina: el 1/1 a las 01:00 UTC todavía es diciembre", () => {
    expect(inicioMesAr(new Date("2027-01-01T01:00:00Z")).toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(inicioMesAr(new Date("2027-01-01T04:00:00Z")).toISOString()).toBe("2027-01-01T03:00:00.000Z");
    expect(inicioMesAr(new Date("2026-12-15T12:00:00Z"), 1).toISOString()).toBe("2027-01-01T03:00:00.000Z");
  });
});

describe("resumenUso", () => {
  it("suma el consumo de IA del tenant y del período, sin mezclar tenants", async () => {
    const ap = "00000000-0000-4000-8000-000000000001";
    await registrarConsumoIa(db, a, [uso, uso, { ...uso, operacion: "extraer" }], { knowledgeItemId: ap });
    await registrarConsumoIa(db, b, [uso]);
    const r = await resumenUso(db, a, new Date(Date.now() - 3600_000), new Date(Date.now() + 3600_000));
    expect(r.ia).toEqual([
      { operacion: "redactar", llamadas: 2, entrada: 200, salida: 100, cacheLectura: 20, cacheEscritura: 10 },
      { operacion: "extraer", llamadas: 1, entrada: 100, salida: 50, cacheLectura: 10, cacheEscritura: 5 },
    ]);
    expect(r.aportes).toBe(1);
    expect(r.publicaciones).toEqual([]);
    const fuera = await resumenUso(db, a, new Date(Date.now() + 3600_000), new Date(Date.now() + 7200_000));
    expect(fuera.ia).toEqual([]);
  });
});
