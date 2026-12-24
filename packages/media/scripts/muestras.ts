// Hoja de muestras del diseño por categoría (imagen de LinkedIn + portada de carrusel).
// Uso: node scripts/muestras.ts salida.png
import { writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import { renderImagen, renderPlaca } from "../src/render.ts";
import { HANKEN_600 } from "../src/recursos.ts";

const cats = ["soluciones", "negocio", "experimentacion", "arquitectura", "iot_infraestructura", "innovacion", "conocimiento", "reflexiones", "novedades"] as const;
const flujo = { tipo: "flujo", titulo: "La IA propone, una persona autoriza", subtitulo: "", carriles: [{ etiqueta: "", pasos: ["Aporte", "Borrador", "Aprobación", "Publicación"] }], columnas: [], destacado: "Aprobación" };
const frase = { tipo: "frase", titulo: "Una respuesta ambigua no se reintenta nunca", subtitulo: "Mejor confirmar a mano que publicar dos veces.", carriles: [], columnas: [], destacado: "" };
const comp = { tipo: "comparacion", titulo: "Revisar no es autorizar", subtitulo: "", carriles: [], columnas: [{ titulo: "La IA", items: ["Redacta", "Marca riesgos"] }, { titulo: "Una persona", items: ["Aprueba esa versión", "Decide cuándo"] }], destacado: "Aprueba esa versión" };
const ejemplos = [flujo, frase, comp];
const url = (b: Buffer) => `data:image/png;base64,${b.toString("base64")}`;
const celdas = [];
for (const [i, c] of cats.entries()) {
  const img = await renderImagen(ejemplos[i % 3] as never, "png", { categoria: c });
  const placa = await renderPlaca({ titulo: "Por qué separar revisar de autorizar", texto: "Un modelo puede equivocarse; la aprobación queda atada a una versión exacta." }, 0, 5, "png", { categoria: c });
  celdas.push({ c, img: url(img), placa: url(placa) });
}
const W = 3 * 640 + 4 * 30, H = 3 * 370 + 4 * 30;
const nodo = {
  type: "div",
  props: {
    style: { width: W, height: H, display: "flex", flexWrap: "wrap", gap: 30, padding: 30, backgroundColor: "#E9E6DF", fontFamily: "Hanken" },
    children: celdas.map((x) => ({
      type: "div",
      props: {
        style: { display: "flex", flexDirection: "column", gap: 8, width: 640 },
        children: [
          { type: "div", props: { style: { display: "flex", fontSize: 22, color: "#1B1D22" }, children: x.c } },
          { type: "div", props: { style: { display: "flex", gap: 16 }, children: [
            { type: "img", props: { src: x.img, width: 330, height: 330 } },
            { type: "img", props: { src: x.placa, width: 264, height: 330 } },
          ] } },
        ],
      },
    })),
  },
};
const svg = await satori(nodo as never, { width: W, height: H, fonts: [{ name: "Hanken", data: Buffer.from(HANKEN_600, "base64"), weight: 600, style: "normal" }] });
writeFileSync(process.argv[2]!, new Resvg(svg).render().asPng());
console.log("ok");
