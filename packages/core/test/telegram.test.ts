import type { Extractor, Redactor } from "@autoria/ai";
import { validarBrief } from "@autoria/contracts";
import { contents, crearDb, knowledgeItems, sembrar } from "@autoria/db";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { procesarAporte, tomarSiguienteAporte } from "../src/procesar.ts";
import { manejarUpdate, mensajeResultado, type ClienteTelegram, type TelegramUpdate } from "../src/telegram.ts";

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

const YO = 111;
let tenantId: string;
let enviados: { chatId: number; texto: string }[];
const telegram: ClienteTelegram = {
  async enviar(chatId, texto) {
    enviados.push({ chatId, texto });
  },
};
const deps = () => ({ db, tenantId: async () => tenantId, usuariosPermitidos: [YO], telegram });

let siguienteId = 1;
function update(mensaje: Partial<NonNullable<TelegramUpdate["message"]>> & { desde?: number; tipo?: string }): TelegramUpdate {
  const { desde = YO, tipo = "private", ...resto } = mensaje;
  return {
    update_id: siguienteId,
    message: { message_id: siguienteId++, from: { id: desde }, chat: { id: desde, type: tipo }, ...resto },
  };
}

const redactor: Redactor = {
  async redactar({ formato }) {
    return {
      modelo: "falso",
      promptVersion: "t@1",
      borrador: {
        cuerpo: "Texto conceptual.",
        hashtags: [],
        placas: formato === "CAROUSEL" ? [{ titulo: "a", texto: "b" }, { titulo: "c", texto: "d" }] : [],
        media_brief: "",
        imagen: { tipo: "frase", titulo: "Idea", subtitulo: "", carriles: [], columnas: [], destacado: "" },
        alt_text: "",
        afirmaciones: [],
        incertidumbres: [],
      },
    };
  },
};

beforeEach(async () => {
  await db.execute(sql`TRUNCATE tenants, users CASCADE`);
  ({ tenantId } = await sembrar(db, "owner@example.com"));
  enviados = [];
});

describe("manejarUpdate", () => {
  it("a un usuario no autorizado le informa su ID y no registra nada", async () => {
    await manejarUpdate(update({ desde: 999, text: "una idea larga sobre arquitectura de agentes" }), deps());
    expect(enviados[0]!.texto).toContain("999");
    expect(await db.select().from(knowledgeItems)).toHaveLength(0);
  });

  it("ignora grupos y responde /start con la ayuda", async () => {
    await manejarUpdate(update({ tipo: "group", text: "una idea larga sobre arquitectura de agentes" }), deps());
    expect(enviados).toHaveLength(0);
    await manejarUpdate(update({ text: "/start" }), deps());
    expect(enviados[0]!.texto).toContain("AutorIA");
  });

  it("registra un brief YAML con su origen de Telegram", async () => {
    const yaml = "autoria: 1\ntitulo: Agentes vs workflows\nque_hice: Comparé ambos enfoques.\nno_mencionar: [ACME]";
    await manejarUpdate(update({ text: yaml }), deps());
    const [k] = await db.select().from(knowledgeItems);
    expect(k!.fuente).toBe("telegram");
    expect(k!.requiereExtraccion).toBe(false);
    expect(k!.origen).toMatchObject({ canal: "telegram", chatId: YO });
    expect(enviados[0]!.texto).toContain("Recibido: «Agentes vs workflows»");
  });

  it("explica los problemas de un brief YAML inválido sin registrarlo", async () => {
    await manejarUpdate(update({ text: "autoria: 1\ntitulo: Sin contexto" }), deps());
    expect(enviados[0]!.texto).toContain("que_hice");
    expect(await db.select().from(knowledgeItems)).toHaveLength(0);
  });

  it("registra texto libre para extracción y pide más contexto si es muy corto", async () => {
    await manejarUpdate(update({ text: "corto" }), deps());
    expect(enviados[0]!.texto).toContain("Contame un poco más");

    const nota = "Hoy migré los workflows de ClienteX a una config central de modelos.\nFue más simple de lo esperado.";
    await manejarUpdate(update({ text: nota }), deps());
    const [k] = await db.select().from(knowledgeItems);
    expect(k!.requiereExtraccion).toBe(true);
    expect(k!.textoOriginal).toBe(nota);
  });

  it("avisa que los audios todavía no están soportados", async () => {
    await manejarUpdate(update({ voice: { file_id: "x" } }), deps());
    expect(enviados[0]!.texto).toContain("audios");
  });
});

describe("extracción en el pipeline", () => {
  const extractor: Extractor = {
    async extraer(_texto, fuente) {
      const r = validarBrief({
        autoria: 1,
        fuente,
        titulo: "Configuración central de modelos",
        que_hice: "Migré workflows a una configuración central de modelos.",
        no_mencionar: ["ClienteX"],
      });
      if (!r.ok) throw new Error();
      return { brief: r.brief, modelo: "falso", promptVersion: "x@1" };
    },
  };

  it("completa el brief con el extractor antes de redactar y respeta los canales", async () => {
    const nota = "Hoy migré los workflows de ClienteX a una config central de modelos. Sirvió.";
    await manejarUpdate(update({ text: nota }), deps());
    const item = (await tomarSiguienteAporte(db))!;
    const r = await procesarAporte(db, redactor, item, { extractor });

    expect(r.estado).toBe("READY");
    expect(r.titulo).toBe("Configuración central de modelos");
    const [k] = await db.select().from(knowledgeItems);
    expect(k!.requiereExtraccion).toBe(false);
    expect(k!.brief.no_mencionar).toEqual(["ClienteX"]);
    expect(k!.brief.canales).toEqual(["linkedin", "instagram"]);
    expect(await db.select().from(contents)).toHaveLength(2);

    const aviso = mensajeResultado(r, "https://autoria.example")!;
    expect(aviso).toContain("Borradores listos");
    expect(aviso).toContain("https://autoria.example/contenidos/");
  });

  it("sin extractor configurado, el aporte de texto libre falla sin reintentos", async () => {
    await manejarUpdate(update({ text: "Una nota suficientemente larga para registrarse." }), deps());
    const r = await procesarAporte(db, redactor, (await tomarSiguienteAporte(db))!);
    expect(r.estado).toBe("FAILED");
    expect(mensajeResultado(r, "https://x")).toContain("No pude generar");
  });
});
