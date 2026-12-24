import { crearDb, sembrar, tenants } from "@autoria/db";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ErrorDominio } from "../src/aprobacion.ts";
import { proximoHueco } from "../src/calendario.ts";
import { actualizarHorarios, listarPerfiles } from "../src/horarios.ts";

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

let tenantId: string;
beforeEach(async () => {
  await db.execute(sql`TRUNCATE tenants, users CASCADE`);
  ({ tenantId } = await sembrar(db, "owner@example.com"));
});

const codigo = async (p: Promise<unknown>) => p.then(() => "OK").catch((e) => (e instanceof ErrorDominio ? e.codigo : "OTRO"));

describe("horarios por red", () => {
  it("guarda un horario por día, ordenado de lunes a domingo, y la sugerencia los respeta", async () => {
    const [li] = (await listarPerfiles(db, tenantId)).filter((p) => p.canal === "linkedin");
    const guardados = await actualizarHorarios(db, tenantId, li!.id, [
      { dia: 0, hora: "10:00" },
      { dia: 3, hora: "18:30" },
    ]);
    expect(guardados).toEqual([
      { dia: 3, hora: "18:30" },
      { dia: 0, hora: "10:00" },
    ]);
    const [actual] = (await listarPerfiles(db, tenantId)).filter((p) => p.canal === "linkedin");
    // Lunes 2027-01-04 08:00 en Mendoza: el próximo hueco es el miércoles 6 a las 18:30.
    const hueco = proximoHueco(actual!, [], new Date("2027-01-04T11:00:00Z"));
    expect(hueco?.toISOString()).toBe("2027-01-06T21:30:00.000Z");
  });

  it("rechaza días u horas inválidos y días repetidos", async () => {
    const [p] = await listarPerfiles(db, tenantId);
    expect(await codigo(actualizarHorarios(db, tenantId, p!.id, [{ dia: 7, hora: "09:00" }]))).toBe("INVALIDO");
    expect(await codigo(actualizarHorarios(db, tenantId, p!.id, [{ dia: 1, hora: "25:00" }]))).toBe("INVALIDO");
    expect(await codigo(actualizarHorarios(db, tenantId, p!.id, [{ dia: 1, hora: "9:00" }]))).toBe("INVALIDO");
    expect(
      await codigo(actualizarHorarios(db, tenantId, p!.id, [{ dia: 1, hora: "09:00" }, { dia: 1, hora: "10:00" }])),
    ).toBe("INVALIDO");
  });

  it("un tenant no puede cambiar los horarios de otro", async () => {
    const [p] = await listarPerfiles(db, tenantId);
    const [otro] = await db.insert(tenants).values({ slug: "otro", nombre: "Otro" }).returning();
    expect(await codigo(actualizarHorarios(db, otro!.id, p!.id, []))).toBe("NO_ENCONTRADO");
    expect(await listarPerfiles(db, otro!.id)).toEqual([]);
  });
});
