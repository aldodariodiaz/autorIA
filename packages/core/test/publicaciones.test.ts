import type { Redactor } from "@autoria/ai";
import { validarBrief, type Borrador } from "@autoria/contracts";
import { contents, crearDb, knowledgeItems, publications, registrarAporte, sembrar } from "@autoria/db";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { aprobarVersion, editarContenido, ErrorDominio, obtenerContenido, rechazarVersion } from "../src/aprobacion.ts";
import { procesarAporte, tomarSiguienteAporte } from "../src/procesar.ts";
import {
  cambiarCategoria,
  cancelarPublicacion,
  devolverACola,
  listarCalendario,
  marcarDesconocida,
  marcarPublicada,
  mensajesRecordatorio,
  pasarAManual,
  registrarPublicacionAutomatica,
  reintentarPublicacion,
  sugerirHueco,
  tomarVencidas,
  verificarAutorizacion,
} from "../src/publicaciones.ts";

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

const borrador: Borrador = {
  cuerpo: "Autenticar personas y sistemas con mecanismos distintos.",
  hashtags: ["seguridad"],
  placas: [],
  media_brief: "",
  imagen: { tipo: "frase", titulo: "Idea", subtitulo: "", carriles: [], columnas: [], destacado: "" },
  alt_text: "",
  afirmaciones: [],
  incertidumbres: [],
};
const redactor: Redactor = {
  async redactar() {
    return { borrador, modelo: "falso", promptVersion: "t@1" };
  },
};

let tenantId: string;
let contentId: string;
const enUnaHora = () => new Date(Date.now() + 3_600_000);

async function detalle() {
  const d = await obtenerContenido(db, tenantId, contentId);
  if (!d) throw new Error("sin contenido");
  return d;
}

async function aprobar(programadaPara?: Date) {
  const v = (await detalle()).versiones[0]!;
  return aprobarVersion(db, tenantId, { versionId: v.id, hash: v.hash, actor: "yo", programadaPara });
}

/** Simula que llegó la hora de la publicación activa. */
async function vencer() {
  await db.execute(sql`UPDATE publications SET programada_para = now() - interval '1 minute' WHERE estado = 'SCHEDULED'`);
}

async function codigo(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "OK";
  } catch (e) {
    if (e instanceof ErrorDominio) return e.codigo;
    throw e;
  }
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE tenants, users CASCADE`);
  ({ tenantId } = await sembrar(db, "owner@example.com"));
  const r = validarBrief({
    autoria: 1,
    fuente: "telegram",
    titulo: "Autenticación de personas y sistemas",
    que_hice: "x",
    canales: ["linkedin"],
    categoria: "iot_infraestructura",
  });
  if (!r.ok) throw new Error();
  await registrarAporte(db, tenantId, r.brief);
  await procesarAporte(db, redactor, (await tomarSiguienteAporte(db))!);
  const [c] = await db.select().from(contents);
  contentId = c!.id;
});

describe("aprobación con ventana", () => {
  it("guarda la categoría del brief y sugiere un hueco del perfil", async () => {
    const [k] = await db.select().from(knowledgeItems);
    expect(k!.categoria).toBe("iot_infraestructura");
    const hueco = await sugerirHueco(db, tenantId, contentId);
    expect(hueco).not.toBeNull();
    expect([2, 4]).toContain(new Date(hueco!.getTime() - 3 * 3_600_000).getUTCDay()); // mar/jue en Mendoza
  });

  it("aprobar con fecha crea la publicación ligada a la aprobación", async () => {
    const fecha = enUnaHora();
    const a = await aprobar(fecha);
    const [p] = await db.select().from(publications);
    expect(p).toMatchObject({ approvalId: a.id, hash: a.hash, estado: "SCHEDULED" });
    expect(a.programadaPara?.getTime()).toBe(fecha.getTime());
    expect((await listarCalendario(db, tenantId))[0]!.categoria).toBe("iot_infraestructura");
  });

  it("rechaza una fecha pasada", async () => {
    expect(await codigo(aprobar(new Date(Date.now() - 3_600_000)))).toBe("INVALIDO");
  });

  it("reprogramar exige reaprobar: cancela la publicación anterior y crea otra", async () => {
    await aprobar(enUnaHora());
    await aprobar(new Date(Date.now() + 7_200_000));
    const ps = await db.select().from(publications);
    expect(ps.map((p) => p.estado).sort()).toEqual(["CANCELLED", "SCHEDULED"]);
  });

  it("editar o rechazar cancela la publicación activa", async () => {
    await aprobar(enUnaHora());
    const v = (await detalle()).versiones[0]!;
    await editarContenido(db, tenantId, { contentId, baseVersionId: v.id, borrador: { ...borrador, cuerpo: "Otro." }, actor: "yo" });
    expect((await db.select().from(publications))[0]!.estado).toBe("CANCELLED");

    await aprobar(enUnaHora());
    const v2 = (await detalle()).versiones[0]!;
    await rechazarVersion(db, tenantId, { versionId: v2.id, hash: v2.hash, actor: "yo" });
    expect((await db.select().from(publications)).every((p) => p.estado === "CANCELLED")).toBe(true);
  });
});

describe("recordatorios y publicación", () => {
  const vencidas = async () => (await tomarVencidas(db)).vencidas;

  it("toma solo las vencidas, una sola vez, y las devuelve a la cola si el envío no se hizo", async () => {
    await aprobar(enUnaHora());
    expect(await vencidas()).toHaveLength(0);
    await vencer();
    const [p] = await vencidas();
    expect(p!.estado).toBe("PUBLISHING");
    expect(await vencidas()).toHaveLength(0);
    await devolverACola(db, p!);
    expect(await vencidas()).toHaveLength(1);
  });

  it("publicación automática: registra el post y deja el contenido publicado", async () => {
    await aprobar(enUnaHora());
    await vencer();
    const [p] = await vencidas();
    await registrarPublicacionAutomatica(db, p!, { externalId: "urn:li:share:1", url: "https://www.linkedin.com/feed/update/urn:li:share:1/" });
    const d = await detalle();
    expect(d.content.estado).toBe("PUBLISHED");
    expect(d.publicacion).toMatchObject({ estado: "PUBLISHED", externalId: "urn:li:share:1", actor: "autoria" });
  });

  it("ambigua queda UNKNOWN, no se reintenta sola y se reconcilia a mano", async () => {
    await aprobar(enUnaHora());
    await vencer();
    const [p] = await vencidas();
    await marcarDesconocida(db, p!, "timeout");
    await db.execute(sql`UPDATE publications SET programada_para = now() - interval '1 hour'`);
    expect(await vencidas()).toHaveLength(0);
    // Mientras está en UNKNOWN no se puede crear otra publicación activa del mismo contenido.
    expect((await detalle()).publicacion!.estado).toBe("UNKNOWN");
    await reintentarPublicacion(db, tenantId, { publicacionId: p!.id, actor: "yo" });
    expect(await vencidas()).toHaveLength(1);
  });

  it("un envío interrumpido (worker caído) pasa a UNKNOWN", async () => {
    await aprobar(enUnaHora());
    await vencer();
    await vencidas();
    await db.execute(sql`UPDATE publications SET updated_at = now() - interval '15 minutes'`);
    const { interrumpidas } = await tomarVencidas(db);
    expect(interrumpidas.map((x) => x.estado)).toEqual(["UNKNOWN"]);
  });

  it("si la red la rechaza pasa a manual y se puede marcar publicada", async () => {
    await aprobar(enUnaHora());
    await vencer();
    const [p] = await vencidas();
    expect(await codigo(marcarPublicada(db, tenantId, { publicacionId: p!.id, actor: "yo" }))).toBe("CONFLICTO");
    await pasarAManual(db, p!, "LinkedIn 403");
    await marcarPublicada(db, tenantId, { publicacionId: p!.id, actor: "yo" });
    expect((await detalle()).content.estado).toBe("PUBLISHED");
  });

  it("verificarAutorizacion cancela si la aprobación dejó de estar vigente", async () => {
    await aprobar(enUnaHora());
    const [p] = await db.select().from(publications);
    expect(await verificarAutorizacion(db, p!)).toBe(true);
    // Cambio por fuera del flujo: el contenido deja de estar aprobado.
    await db.update(contents).set({ estado: "PENDING_APPROVAL" }).where(eq(contents.id, contentId));
    expect(await verificarAutorizacion(db, p!)).toBe(false);
    expect((await db.select().from(publications))[0]!.estado).toBe("CANCELLED");
  });

  it("marcar publicada es idempotente y bloquea cambios posteriores", async () => {
    await aprobar(enUnaHora());
    const [p] = await db.select().from(publications);
    expect(await codigo(marcarPublicada(db, tenantId, { publicacionId: p!.id, actor: "yo", url: "http://x" }))).toBe("INVALIDO");
    await marcarPublicada(db, tenantId, { publicacionId: p!.id, actor: "yo", url: "https://linkedin.com/x" });
    await marcarPublicada(db, tenantId, { publicacionId: p!.id, actor: "yo" });
    const d = await detalle();
    expect(d.content.estado).toBe("PUBLISHED");
    expect(d.publicacion).toMatchObject({ estado: "PUBLISHED", url: "https://linkedin.com/x" });
    expect(d.aprobacionVigente).not.toBeNull();
    expect(await codigo(aprobar(enUnaHora()))).toBe("NO_APROBABLE");
    const v = d.versiones[0]!;
    const editar = editarContenido(db, tenantId, { contentId, baseVersionId: v.id, borrador: { ...borrador, cuerpo: "y" }, actor: "yo" });
    expect(await codigo(editar)).toBe("NO_APROBABLE");
  });

  it("no se puede marcar publicada una cancelada", async () => {
    await aprobar(enUnaHora());
    const [p] = await db.select().from(publications);
    await cancelarPublicacion(db, tenantId, { publicacionId: p!.id, actor: "yo" });
    expect(await codigo(marcarPublicada(db, tenantId, { publicacionId: p!.id, actor: "yo" }))).toBe("NO_APROBABLE");
    expect((await detalle()).content.estado).toBe("APPROVED");
  });

  it("arma el aviso y el texto a copiar por separado", () => {
    const [aviso, texto] = mensajesRecordatorio(
      { canal: "instagram", contentId: "c1" },
      "Tema",
      { ...borrador, placas: [{ titulo: "Uno", texto: "Dos" }] },
      "https://autoria.example",
    );
    expect(aviso).toContain("Hora de publicar en Instagram: «Tema»");
    expect(aviso).toContain("1. Uno — Dos");
    expect(aviso).toContain("https://autoria.example/contenidos/c1");
    expect(texto).toBe(`${borrador.cuerpo}\n\n#seguridad`);
  });
});

describe("categoría", () => {
  it("se puede corregir y valida el valor", async () => {
    const [k] = await db.select().from(knowledgeItems);
    await cambiarCategoria(db, tenantId, k!.id, "arquitectura");
    expect((await detalle()).aporte.categoria).toBe("arquitectura");
    expect(await codigo(cambiarCategoria(db, tenantId, k!.id, "inventada"))).toBe("INVALIDO");
  });
});
