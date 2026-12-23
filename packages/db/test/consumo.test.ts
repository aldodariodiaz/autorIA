import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { crearDb } from "../src/client.ts";
import { costoUsd, inicioMesAr, registrarConsumoIa, resumenUso } from "../src/consumo.ts";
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
      { operacion: "redactar", modelo: "m", llamadas: 2, entrada: 200, salida: 100, cacheLectura: 20, cacheEscritura: 10 },
      { operacion: "extraer", modelo: "m", llamadas: 1, entrada: 100, salida: 50, cacheLectura: 10, cacheEscritura: 5 },
    ]);
    expect(r.aportes).toBe(1);
    expect(r.publicaciones).toEqual([]);
    const fuera = await resumenUso(db, a, new Date(Date.now() + 3600_000), new Date(Date.now() + 7200_000));
    expect(fuera.ia).toEqual([]);
  });
});

describe("costoUsd", () => {
  it("calcula con la tarifa del modelo, también con sufijo de fecha", () => {
    // 1M entrada × 4 + 100k salida × 20 + 1M caché leída × 0,20 + 100k caché escrita × 5 = 4 + 2 + 0,2 + 0,5
    const t = { entrada: 1_000_000, salida: 100_000, cacheLectura: 1_000_000, cacheEscritura: 100_000 };
    expect(costoUsd("claude-opus-5-5", t)).toBeCloseTo(6.7);
    expect(costoUsd("claude-opus-5-5-20261101", t)).toBeCloseTo(6.7);
    expect(costoUsd("claude-sonnet-5-5", t)).toBeCloseTo(3.35);
  });

  it("un modelo sin precio cargado no inventa un costo", () => {
    expect(costoUsd("otro-modelo", { entrada: 1, salida: 1, cacheLectura: 0, cacheEscritura: 0 })).toBeNull();
  });
});
