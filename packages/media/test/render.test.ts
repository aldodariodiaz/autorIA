import { CATEGORIAS, type Imagen } from "@autoria/contracts";
import { describe, expect, it } from "vitest";
import { ESTILO_CATEGORIA, renderImagen, renderPlaca, TAMANOS } from "../src/index.ts";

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

  it("dibuja en JPEG para Instagram", async () => {
    const j = await renderPlaca({ titulo: "Hola", texto: "Texto" }, 1, 5, "jpeg");
    expect([...j.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect(j.length).toBeLessThan(8 * 1024 * 1024);
  });
});

describe("diseño por categoría", () => {
  const frase: Imagen = { tipo: "frase", titulo: "Idea clave", subtitulo: "", carriles: [], columnas: [], destacado: "" };

  it("cada categoría tiene ícono y tema, y cambia el dibujo respecto de sin categoría", async () => {
    const base = await renderImagen(frase);
    for (const categoria of CATEGORIAS) {
      expect(ESTILO_CATEGORIA[categoria].icono).toMatch(/^M/);
      const img = await renderImagen(frase, "png", { categoria });
      expect(img.equals(base)).toBe(false);
      const placa = await renderPlaca({ titulo: "Hola", texto: "Texto" }, 0, 3, "png", { categoria });
      expect([...placa.subarray(1, 4)].map((b) => String.fromCharCode(b)).join("")).toBe("PNG");
    }
  });

  it("es determinístico: misma especificación y categoría, mismos bytes", async () => {
    const a = await renderImagen(frase, "png", { categoria: "arquitectura" });
    const b = await renderImagen(frase, "png", { categoria: "arquitectura" });
    expect(a.equals(b)).toBe(true);
  });
});
