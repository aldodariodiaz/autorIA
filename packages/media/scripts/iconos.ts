// Genera los íconos de la PWA del panel en la carpeta pasada como argumento (apps/web/public/icons).
// Uso: node scripts/iconos.ts ../../apps/web/public/icons
import { Resvg } from "@resvg/resvg-js";
import { mkdirSync, writeFileSync } from "node:fs";
import satori from "satori";
import { HANKEN_600 } from "../src/recursos.ts";

const dir = process.argv[2]!;
mkdirSync(dir, { recursive: true });
const fuente = [{ name: "Hanken", data: Buffer.from(HANKEN_600, "base64"), weight: 600 as const, style: "normal" as const }];

/** escala: fracción del lado que ocupa la marca (más chica en "maskable" por la zona segura). */
async function icono(lado: number, escala: number, archivo: string) {
  const letra = Math.round(lado * 0.62 * escala);
  const cuadrado = Math.round(lado * 0.11 * escala);
  const nodo = {
    type: "div",
    props: {
      style: { width: lado, height: lado, display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: "#0F3D36" },
      children: {
        type: "div",
        props: {
          style: { display: "flex", alignItems: "flex-end", gap: Math.round(cuadrado * 0.35) },
          children: [
            { type: "div", props: { style: { fontFamily: "Hanken", fontSize: letra, fontWeight: 600, color: "#F3F0EA", lineHeight: 1 }, children: "A" } },
            { type: "div", props: { style: { width: cuadrado, height: cuadrado, backgroundColor: "#FF5B24", marginBottom: Math.round(letra * 0.12) } } },
          ],
        },
      },
    },
  };
  const svg = await satori(nodo as never, { width: lado, height: lado, fonts: fuente });
  writeFileSync(`${dir}/${archivo}`, new Resvg(svg).render().asPng());
}

await icono(192, 1, "icon-192.png");
await icono(512, 1, "icon-512.png");
await icono(512, 0.72, "maskable-512.png");
await icono(180, 1, "apple-touch-icon.png");
await icono(32, 1, "favicon-32.png");
console.log("ok");
