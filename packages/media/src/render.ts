import type { Imagen } from "@autoria/contracts";
import { Resvg } from "@resvg/resvg-js";
import jpeg from "jpeg-js";
import satori from "satori";
import { HANKEN_400, HANKEN_600, MONO_500 } from "./recursos.ts";

// Render determinístico de imágenes con la identidad visual (sistema de diseño Didatic):
// la misma especificación produce siempre la misma imagen. Versionado en VERSION_RENDER.
export const VERSION_RENDER = "render@2";

const C = {
  pino: "#0F3D36",
  grafito: "#1B1D22",
  senal: "#FF5B24",
  pinoClaro: "#2F7A6E",
  /** Pino un punto más oscuro para nodos sobre fondo Pino. */
  pinoOscuro: "#0B302A",
  hueso: "#F3F0EA",
  niebla: "#DAD7D0",
  textoSec: "#5F5D58",
};

export const TAMANOS = {
  linkedin: { ancho: 1200, alto: 1200 },
  placa: { ancho: 1080, alto: 1350 },
} as const;

type Nodo = { type: string; props: Record<string, unknown> };
type Estilo = Record<string, string | number>;

function h(type: string, style: Estilo, ...children: (Nodo | string | null | false)[]): Nodo {
  const hijos = children.filter((c): c is Nodo | string => c !== null && c !== false);
  return { type, props: { style: { display: "flex", ...style }, children: hijos.length === 1 ? hijos[0] : hijos } };
}

const corto = (s: string, max: number) => {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

let fuentes: Parameters<typeof satori>[1]["fonts"] | undefined;
function cargarFuentes() {
  fuentes ??= [
    { name: "Hanken", data: Buffer.from(HANKEN_400, "base64"), weight: 400, style: "normal" },
    { name: "Hanken", data: Buffer.from(HANKEN_600, "base64"), weight: 600, style: "normal" },
    { name: "Mono", data: Buffer.from(MONO_500, "base64"), weight: 500, style: "normal" },
  ];
  return fuentes;
}

/** png para vista previa y LinkedIn; jpeg para Instagram (solo acepta JPEG). */
export type Formato = "png" | "jpeg";

async function rasterizar(nodo: Nodo, ancho: number, alto: number, formato: Formato): Promise<Buffer> {
  const svg = await satori(nodo as never, { width: ancho, height: alto, fonts: cargarFuentes() });
  const img = new Resvg(svg, { fitTo: { mode: "width", value: ancho } }).render();
  if (formato === "png") return Buffer.from(img.asPng());
  return Buffer.from(jpeg.encode({ data: img.pixels, width: img.width, height: img.height }, 92).data);
}

const PAD = 96;
/** Filete fijo abajo a la izquierda. */
const pie = (contenido: Nodo) => h("div", { position: "absolute", left: PAD, bottom: PAD - 20 }, contenido);

/** Marcador propio: cuadrado en Señal. */
const marcador = (lado: number) => h("div", { width: lado, height: lado, backgroundColor: C.senal, flexShrink: 0 });

function cuerpoFlujo(im: Imagen): Nodo {
  const carriles = im.carriles.filter((c) => c.pasos.length).slice(0, 3);
  const destacado = im.destacado.trim().toLowerCase();
  return h(
    "div",
    { flexDirection: "column", gap: 56, width: "100%" },
    ...carriles.map((c) =>
      h(
        "div",
        { flexDirection: "column", gap: 18 },
        c.etiqueta.trim()
          ? h(
              "div",
              { fontFamily: "Mono", fontSize: 22, letterSpacing: 1.5, textTransform: "uppercase", color: C.niebla },
              corto(c.etiqueta, 40),
            )
          : null,
        h(
          "div",
          { alignItems: "center", width: "100%" },
          ...c.pasos.slice(0, 4).flatMap((p, i) => {
            const activo = destacado !== "" && p.trim().toLowerCase() === destacado;
            const caja = h(
              "div",
              {
                flex: 1,
                minHeight: 120,
                padding: "18px 20px",
                alignItems: "center",
                justifyContent: "center",
                gap: 14,
                textAlign: "center",
                fontSize: 30,
                fontWeight: 600,
                lineHeight: 1.2,
                color: activo ? C.pino : C.hueso,
                backgroundColor: activo ? C.hueso : C.pinoOscuro,
                border: `2px solid ${activo ? C.hueso : C.pinoClaro}`,
                borderRadius: 4,
              },
              activo ? marcador(14) : null,
              corto(p, 28),
            );
            return i === 0 ? [caja] : [h("div", { width: 44, height: 2, backgroundColor: C.pinoClaro, flexShrink: 0 }), caja];
          }),
        ),
      ),
    ),
  );
}

function cuerpoComparacion(im: Imagen): Nodo {
  const destacado = im.destacado.trim().toLowerCase();
  return h(
    "div",
    { gap: 32, width: "100%" },
    ...im.columnas.slice(0, 2).map((col, i) =>
      h(
        "div",
        {
          flex: 1,
          minWidth: 0,
          flexDirection: "column",
          gap: 22,
          padding: 36,
          backgroundColor: i === 0 ? C.pinoOscuro : C.hueso,
          border: `2px solid ${i === 0 ? C.pinoClaro : C.hueso}`,
          borderRadius: 4,
        },
        h("div", { fontSize: 36, fontWeight: 600, color: i === 0 ? C.hueso : C.pino }, corto(col.titulo, 30)),
        ...col.items.slice(0, 4).map((it) =>
          h(
            "div",
            { gap: 16, alignItems: "flex-start", fontSize: 28, lineHeight: 1.35, color: i === 0 ? C.hueso : C.grafito },
            h("div", { marginTop: 12, flexShrink: 0 }, it.trim().toLowerCase() === destacado ? marcador(14) : h("div", { width: 14, height: 14, border: `2px solid ${i === 0 ? C.niebla : C.pino}` })),
            h("div", { flex: 1, minWidth: 0 }, corto(it, 60)),
          ),
        ),
      ),
    ),
  );
}

/**
 * Imagen representativa (LinkedIn y otros): fondo Pino (sección oscura Didatic), título, cuerpo según el tipo.
 */
export async function renderImagen(im: Imagen, formato: Formato = "png"): Promise<Buffer> {
  const { ancho, alto } = TAMANOS.linkedin;
  const esFrase = im.tipo === "frase";
  const cabecera = h(
    "div",
    { flexDirection: "column", gap: 20, width: "100%" },
    h(
      "div",
      { gap: 22, alignItems: "flex-start" },
      h("div", { marginTop: esFrase ? 26 : 18 }, marcador(esFrase ? 22 : 18)),
      h(
        "div",
        {
          flex: 1,
          minWidth: 0,
          fontSize: esFrase ? 84 : 60,
          fontWeight: 600,
          lineHeight: 1.12,
          letterSpacing: -1,
          color: C.hueso,
        },
        corto(im.titulo, esFrase ? 110 : 70),
      ),
    ),
    im.subtitulo.trim()
      ? h("div", { fontSize: esFrase ? 38 : 32, lineHeight: 1.4, color: C.niebla, paddingLeft: esFrase ? 44 : 40, width: "100%" }, corto(im.subtitulo, 120))
      : null,
  );
  const cuerpo = im.tipo === "flujo" ? cuerpoFlujo(im) : im.tipo === "comparacion" ? cuerpoComparacion(im) : null;
  return rasterizar(
    h(
      "div",
      {
        width: ancho,
        height: alto,
        position: "relative",
        backgroundColor: C.pino,
        fontFamily: "Hanken",
      },
      h(
        "div",
        {
          position: "absolute",
          left: PAD,
          top: PAD,
          width: ancho - 2 * PAD,
          height: alto - 2 * PAD - 60,
          flexDirection: "column",
          justifyContent: "center",
          gap: 88,
        },
        cabecera,
        cuerpo,
      ),
      pie(h("div", { height: 4, width: 120, backgroundColor: C.pinoClaro })),
    ),
    ancho,
    alto,
    formato,
  );
}

/** Placa de carrusel (1080×1350). Portada y cierre en Pino; el resto alterna Hueso. */
export async function renderPlaca(
  placa: { titulo: string; texto: string },
  indice: number,
  total: number,
  formato: Formato = "png",
): Promise<Buffer> {
  const { ancho, alto } = TAMANOS.placa;
  const oscura = indice === 0 || indice === total - 1 || indice % 2 === 0;
  const frente = oscura ? C.hueso : C.grafito;
  return rasterizar(
    h(
      "div",
      {
        width: ancho,
        height: alto,
        position: "relative",
        backgroundColor: oscura ? C.pino : C.hueso,
        fontFamily: "Hanken",
        color: frente,
      },
      h(
        "div",
        { position: "absolute", left: PAD, top: PAD, width: ancho - 2 * PAD, justifyContent: "space-between", alignItems: "center" },
        marcador(22),
        h("div", { fontFamily: "Mono", fontSize: 26, letterSpacing: 2, color: oscura ? C.niebla : C.textoSec }, `${indice + 1} / ${total}`),
      ),
      h(
        "div",
        { position: "absolute", left: PAD, top: PAD + 80, width: ancho - 2 * PAD, height: alto - 2 * PAD - 160, flexDirection: "column", justifyContent: "center", gap: 40 },
        h(
          "div",
          { width: "100%", fontSize: indice === 0 ? 92 : 72, fontWeight: 600, lineHeight: 1.1, letterSpacing: -1, color: oscura ? C.hueso : C.pino },
          corto(placa.titulo, 60),
        ),
        h("div", { width: "100%", fontSize: 40, lineHeight: 1.45, color: frente }, corto(placa.texto, 240)),
      ),
      pie(h("div", { height: 4, width: 120, backgroundColor: oscura ? C.pinoClaro : C.niebla })),
    ),
    ancho,
    alto,
    formato,
  );
}
