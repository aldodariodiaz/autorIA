import { ETIQUETA_CATEGORIA, type Categoria, type Imagen } from "@autoria/contracts";
import { Resvg } from "@resvg/resvg-js";
import jpeg from "jpeg-js";
import satori from "satori";
import { HANKEN_400, HANKEN_600, MONO_500 } from "./recursos.ts";

// Render determinístico de imágenes con la identidad visual (sistema de diseño Didatic):
// la misma especificación produce siempre la misma imagen. Versionado en VERSION_RENDER.
export const VERSION_RENDER = "render@4";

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

/** Colores de una variante de fondo. Todas dentro de la paleta Didatic. */
type Tema = {
  fondo: string;
  titulo: string;
  subtitulo: string;
  etiqueta: string;
  caja: string;
  cajaBorde: string;
  cajaTexto: string;
  activoFondo: string;
  activoTexto: string;
  conector: string;
  filete: string;
  icono: string;
  colA: { fondo: string; borde: string; titulo: string; texto: string; vineta: string };
  colB: { fondo: string; borde: string; titulo: string; texto: string; vineta: string };
  /** Fondo de las placas intermedias del carrusel (alterna con el principal). */
  alterno: "hueso" | "pino";
};

const OSCURO_BASE = {
  titulo: C.hueso,
  subtitulo: C.niebla,
  etiqueta: C.niebla,
  cajaBorde: C.pinoClaro,
  cajaTexto: C.hueso,
  activoFondo: C.hueso,
  activoTexto: C.pino,
  conector: C.pinoClaro,
  filete: C.pinoClaro,
  icono: C.niebla,
  colB: { fondo: C.hueso, borde: C.hueso, titulo: C.pino, texto: C.grafito, vineta: C.pino },
  alterno: "hueso" as const,
};

export const TEMAS = {
  pino: { ...OSCURO_BASE, fondo: C.pino, caja: C.pinoOscuro, colA: { fondo: C.pinoOscuro, borde: C.pinoClaro, titulo: C.hueso, texto: C.hueso, vineta: C.niebla } },
  grafito: { ...OSCURO_BASE, fondo: C.grafito, caja: "#24272D", colA: { fondo: "#24272D", borde: C.pinoClaro, titulo: C.hueso, texto: C.hueso, vineta: C.niebla } },
  hueso: {
    fondo: C.hueso,
    titulo: C.pino,
    subtitulo: C.textoSec,
    etiqueta: C.textoSec,
    caja: "#FFFFFF",
    cajaBorde: C.niebla,
    cajaTexto: C.grafito,
    activoFondo: C.pino,
    activoTexto: C.hueso,
    conector: C.pino,
    filete: C.niebla,
    icono: C.pino,
    colA: { fondo: C.pino, borde: C.pino, titulo: C.hueso, texto: C.hueso, vineta: C.niebla },
    colB: { fondo: "#FFFFFF", borde: C.niebla, titulo: C.pino, texto: C.grafito, vineta: C.pino },
    alterno: "pino" as const,
  },
} satisfies Record<string, Tema>;

/**
 * Paleta secundaria: cada familia (Pino, Grafito, Hueso) se abre en tres tonos vecinos, para que
 * las categorías se distingan sin salir del carácter de la marca. `caja` es el tono de nodos y
 * columnas sobre ese fondo (solo en los oscuros).
 */
export const PALETA_SECUNDARIA = {
  pino: { fondo: C.pino, caja: C.pinoOscuro },
  petroleo: { fondo: "#123A4A", caja: "#0C2C39" },
  musgo: { fondo: "#2E3B1F", caja: "#232E17" },
  grafito: { fondo: C.grafito, caja: "#24272D" },
  noche: { fondo: "#19243A", caja: "#22304A" },
  berenjena: { fondo: "#2B1E33", caja: "#372940" },
  hueso: { fondo: C.hueso, caja: "#FFFFFF" },
  arena: { fondo: "#EADFCB", caja: "#FFFFFF" },
  durazno: { fondo: "#F8E2D6", caja: "#FFFFFF" },
} as const;

/** Familia, tono e ícono por categoría (trazo lineal de 2 px y esquinas rectas, guía Didatic). */
export const ESTILO_CATEGORIA: Record<Categoria, { tema: keyof typeof TEMAS; tono: keyof typeof PALETA_SECUNDARIA; icono: string }> = {
  soluciones: { tema: "pino", tono: "pino", icono: "M3 3h18v18H3z M7 12l3.5 3.5L17 9" },
  negocio: { tema: "pino", tono: "petroleo", icono: "M3 3v18h18 M7 15l4-4 3 3 6-6 M15 8h5v5" },
  experimentacion: { tema: "pino", tono: "musgo", icono: "M8 3h8 M10 3v6L4 21h16L14 9V3 M7 15h10" },
  arquitectura: { tema: "grafito", tono: "grafito", icono: "M3 3h7v7H3z M14 14h7v7h-7z M6.5 10v7.5H14 M10 6.5h7.5V14" },
  iot_infraestructura: { tema: "grafito", tono: "noche", icono: "M3 4h18v6H3z M3 14h18v6H3z M7 7h2 M7 17h2" },
  innovacion: { tema: "grafito", tono: "berenjena", icono: "M12 2v5 M12 17v5 M2 12h5 M17 12h5 M5 5l3.5 3.5 M15.5 15.5L19 19 M19 5l-3.5 3.5 M8.5 15.5L5 19" },
  conocimiento: { tema: "hueso", tono: "hueso", icono: "M2 5h7l3 2 3-2h7v14h-7l-3 2-3-2H2z M12 7v14" },
  reflexiones: { tema: "hueso", tono: "arena", icono: "M3 4h18v12H11l-6 4v-4H3z M7 8h10 M7 12h6" },
  novedades: { tema: "hueso", tono: "durazno", icono: "M3 9h4l10-5v16L7 15H3z M7 15v5h3 M20 9v6" },
};

/** Opciones de estilo: sin categoría se usa el tema Pino sin ícono (diseño anterior). */
export type EstiloImagen = { categoria?: Categoria | null };

function temaDe(e?: EstiloImagen): Tema {
  if (!e?.categoria) return TEMAS.pino;
  const { tema, tono } = ESTILO_CATEGORIA[e.categoria];
  const base: Tema = TEMAS[tema];
  const { fondo, caja } = PALETA_SECUNDARIA[tono];
  if (tema === "hueso") return { ...base, fondo };
  return { ...base, fondo, caja, colA: { ...base.colA, fondo: caja } };
}

function icono(d: string, lado: number, color: string): Nodo {
  return {
    type: "svg",
    props: {
      width: lado,
      height: lado,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: color,
      // Trazo visible de ~4 px a cualquier tamaño (ícono lineal, no un bloque).
      strokeWidth: Math.min(2, (24 * 4) / lado),
      strokeLinecap: "square",
      strokeLinejoin: "miter",
      children: d.split(" M").map((seg, i) => ({ type: "path", props: { d: i === 0 ? seg : `M${seg}` } })),
    },
  };
}

/** Ícono chico y nombre de la categoría (arriba a la izquierda). */
function etiquetaCategoria(categoria: Categoria, colorIcono: string, colorTexto: string): Nodo {
  return h(
    "div",
    { alignItems: "center", gap: 14 },
    icono(ESTILO_CATEGORIA[categoria].icono, 34, colorIcono),
    h("div", { fontFamily: "Mono", fontSize: 24, letterSpacing: 2.5, textTransform: "uppercase", color: colorTexto }, ETIQUETA_CATEGORIA[categoria]),
  );
}

function rotuloCategoria(categoria: Categoria | null | undefined, t: Tema): Nodo | null {
  if (!categoria) return null;
  return h("div", { position: "absolute", left: PAD, top: PAD - 40 }, etiquetaCategoria(categoria, t.icono, t.etiqueta));
}

/** Ícono de la categoría, abajo a la derecha (alineado con el filete). */
function iconoCategoria(categoria: Categoria | null | undefined, color: string, lado = 88): Nodo | null {
  if (!categoria) return null;
  return h("div", { position: "absolute", right: PAD, bottom: PAD - 20 - lado / 2 + 2 }, icono(ESTILO_CATEGORIA[categoria].icono, lado, color));
}

function cuerpoFlujo(im: Imagen, t: Tema): Nodo {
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
              { fontFamily: "Mono", fontSize: 22, letterSpacing: 1.5, textTransform: "uppercase", color: t.etiqueta },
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
                color: activo ? t.activoTexto : t.cajaTexto,
                backgroundColor: activo ? t.activoFondo : t.caja,
                border: `2px solid ${activo ? t.activoFondo : t.cajaBorde}`,
                borderRadius: 4,
              },
              activo ? marcador(14) : null,
              corto(p, 28),
            );
            return i === 0 ? [caja] : [h("div", { width: 44, height: 2, backgroundColor: t.conector, flexShrink: 0 }), caja];
          }),
        ),
      ),
    ),
  );
}

function cuerpoComparacion(im: Imagen, t: Tema): Nodo {
  const destacado = im.destacado.trim().toLowerCase();
  return h(
    "div",
    { gap: 32, width: "100%" },
    ...im.columnas.slice(0, 2).map((col, i) => {
      const k = i === 0 ? t.colA : t.colB;
      return h(
        "div",
        {
          flex: 1,
          minWidth: 0,
          flexDirection: "column",
          gap: 22,
          padding: 36,
          backgroundColor: k.fondo,
          border: `2px solid ${k.borde}`,
          borderRadius: 4,
        },
        h("div", { fontSize: 36, fontWeight: 600, color: k.titulo }, corto(col.titulo, 30)),
        ...col.items.slice(0, 4).map((it) =>
          h(
            "div",
            { gap: 16, alignItems: "flex-start", fontSize: 28, lineHeight: 1.35, color: k.texto },
            h("div", { marginTop: 12, flexShrink: 0 }, it.trim().toLowerCase() === destacado ? marcador(14) : h("div", { width: 14, height: 14, border: `2px solid ${k.vineta}` })),
            h("div", { flex: 1, minWidth: 0 }, corto(it, 60)),
          ),
        ),
      );
    }),
  );
}

/**
 * Imagen representativa (LinkedIn y otros): fondo Pino (sección oscura Didatic), título, cuerpo según el tipo.
 */
export async function renderImagen(im: Imagen, formato: Formato = "png", estilo?: EstiloImagen): Promise<Buffer> {
  const { ancho, alto } = TAMANOS.linkedin;
  const t = temaDe(estilo);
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
          color: t.titulo,
        },
        corto(im.titulo, esFrase ? 110 : 70),
      ),
    ),
    im.subtitulo.trim()
      ? h("div", { fontSize: esFrase ? 38 : 32, lineHeight: 1.4, color: t.subtitulo, paddingLeft: esFrase ? 44 : 40, width: "100%" }, corto(im.subtitulo, 120))
      : null,
  );
  const cuerpo = im.tipo === "flujo" ? cuerpoFlujo(im, t) : im.tipo === "comparacion" ? cuerpoComparacion(im, t) : null;
  return rasterizar(
    h(
      "div",
      {
        width: ancho,
        height: alto,
        position: "relative",
        backgroundColor: t.fondo,
        fontFamily: "Hanken",
      },
      rotuloCategoria(estilo?.categoria, t),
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
      pie(h("div", { height: 4, width: 120, backgroundColor: t.filete })),
      iconoCategoria(estilo?.categoria, t.icono),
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
  estilo?: EstiloImagen,
): Promise<Buffer> {
  const { ancho, alto } = TAMANOS.placa;
  const t = temaDe(estilo);
  const principal = indice === 0 || indice === total - 1 || indice % 2 === 0;
  // Placas principales con el tema de la categoría; las intermedias alternan (Hueso o Pino).
  const fondo = principal ? t.fondo : t.alterno === "hueso" ? C.hueso : C.pino;
  const oscura = principal ? t.titulo === C.hueso : t.alterno === "pino";
  const frente = oscura ? C.hueso : C.grafito;
  const extremo = indice === 0 || indice === total - 1;
  return rasterizar(
    h(
      "div",
      {
        width: ancho,
        height: alto,
        position: "relative",
        backgroundColor: fondo,
        fontFamily: "Hanken",
        color: frente,
      },
      h(
        "div",
        { position: "absolute", left: PAD, top: PAD, width: ancho - 2 * PAD, justifyContent: "space-between", alignItems: "center" },
        estilo?.categoria && indice === 0
          ? etiquetaCategoria(estilo.categoria, oscura ? C.niebla : C.pino, oscura ? C.niebla : C.textoSec)
          : marcador(22),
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
      extremo ? iconoCategoria(estilo?.categoria, oscura ? C.niebla : C.pino, 80) : null,
    ),
    ancho,
    alto,
    formato,
  );
}
