import { describe, expect, it } from "vitest";
import { describirFecha } from "../app/contenidos/[id]/campo-fecha";

describe("describirFecha", () => {
  it("muestra día de la semana, fecha, hora y distancia desde hoy", () => {
    expect(describirFecha("2026-12-30T09:00", "2026-12-23")).toBe("miércoles 30/12 a las 09:00 · en 7 días");
    expect(describirFecha("2026-12-24T19:00", "2026-12-23")).toBe("jueves 24/12 a las 19:00 · mañana");
    expect(describirFecha("2026-12-23T22:30", "2026-12-23")).toBe("miércoles 23/12 a las 22:30 · hoy");
  });

  it("cruza meses y años y avisa si quedó en el pasado", () => {
    expect(describirFecha("2027-01-05T09:00", "2026-12-30")).toBe("martes 05/01 a las 09:00 · en 6 días");
    expect(describirFecha("2026-12-21T09:00", "2026-12-23")).toBe("lunes 21/12 a las 09:00 · hace 2 días");
  });

  it("valor incompleto no describe nada", () => {
    expect(describirFecha("", "2026-12-23")).toBeNull();
  });
});
