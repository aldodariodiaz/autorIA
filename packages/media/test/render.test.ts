import { describe, expect, it } from "vitest";
import { renderImagen, renderPlaca, TAMANOS } from "../src/index.ts";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const dims = (b: Buffer) => ({ ancho: b.readUInt32BE(16), alto: b.readUInt32BE(20) });

describe("render", () => {
  it("dibuja los tres tipos como PNG del tamaño esperado y es determinístico", async () => {
    for (const tipo of ["frase", "flujo", "comparacion"] as const) {
      const im = {
        tipo,
        titulo: "Título",
        subtitulo: "Bajada",
        carriles: [{ etiqueta: "A", pasos: ["uno", "dos"] }],
        columnas: [{ titulo: "X", items: ["a"] }, { titulo: "Y", items: ["b"] }],
        destacado: "dos",
      };
      const a = await renderImagen(im);
      expect(a.subarray(0, 4)).toEqual(PNG);
      expect(dims(a)).toEqual(TAMANOS.linkedin);
      expect((await renderImagen(im)).equals(a)).toBe(true);
    }
  });

  it("dibuja placas de carrusel 1080×1350", async () => {
    const b = await renderPlaca({ titulo: "Hola", texto: "Texto con acentos: ñandú, ¿qué?" }, 0, 5);
    expect(dims(b)).toEqual(TAMANOS.placa);
  });
});
