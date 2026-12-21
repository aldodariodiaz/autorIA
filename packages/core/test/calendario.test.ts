import { describe, expect, it } from "vitest";
import { aLocal, fechaEnZona, proximoHueco } from "../src/calendario.ts";

const MZA = "America/Argentina/Mendoza"; // UTC-3, sin horario de verano
const perfil = {
  zonaHoraria: MZA,
  horarios: [
    { dia: 2, hora: "09:00" }, // martes
    { dia: 4, hora: "09:00" }, // jueves
  ],
};

describe("fechas en zona", () => {
  it("convierte hora local a UTC y vuelve", () => {
    const d = fechaEnZona("2026-12-22T09:00", MZA);
    expect(d.toISOString()).toBe("2026-12-22T12:00:00.000Z");
    expect(aLocal(d, MZA)).toBe("2026-12-22T09:00");
  });

  it("respeta el horario de verano de otras zonas", () => {
    expect(fechaEnZona("2026-07-01T09:00", "Europe/Madrid").toISOString()).toBe("2026-07-01T07:00:00.000Z");
    expect(fechaEnZona("2026-01-15T09:00", "Europe/Madrid").toISOString()).toBe("2026-01-15T08:00:00.000Z");
  });
});

describe("proximoHueco", () => {
  const lunes = fechaEnZona("2026-12-21T15:00", MZA);

  it("elige el próximo día y hora del perfil", () => {
    expect(aLocal(proximoHueco(perfil, [], lunes)!, MZA)).toBe("2026-12-22T09:00");
  });

  it("saltea días ocupados y huecos ya pasados", () => {
    const ocupado = [fechaEnZona("2026-12-22T09:00", MZA)];
    expect(aLocal(proximoHueco(perfil, ocupado, lunes)!, MZA)).toBe("2026-12-24T09:00");
    const martesTarde = fechaEnZona("2026-12-22T10:00", MZA);
    expect(aLocal(proximoHueco(perfil, [], martesTarde)!, MZA)).toBe("2026-12-24T09:00");
  });

  it("sin horarios no sugiere nada", () => {
    expect(proximoHueco({ zonaHoraria: MZA, horarios: [] }, [], lunes)).toBeNull();
  });
});
