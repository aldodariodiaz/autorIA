import type { Redactor } from "@autoria/ai";
import { validarBrief, type Borrador } from "@autoria/contracts";
import { contents, crearDb, registrarAporte, sembrar, tenants } from "@autoria/db";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  aprobacionVigente,
  aprobarVersion,
  editarContenido,
  ErrorDominio,
  obtenerContenido,
  rechazarVersion,
} from "../src/aprobacion.ts";
import { procesarAporte, tomarSiguienteAporte } from "../src/procesar.ts";

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

const base: Borrador = {
  cuerpo: "Separar orquestación de lógica de negocio.",
  hashtags: ["arquitectura"],
  placas: [],
  media_brief: "",
  imagen: { tipo: "frase", titulo: "Idea", subtitulo: "", carriles: [], columnas: [], destacado: "" },
  alt_text: "",
  afirmaciones: [],
  incertidumbres: [],
};
const redactor: Redactor = {
  async redactar() {
    return { borrador: base, modelo: "falso", promptVersion: "test@1" };
  },
};

let tenantId: string;
let contentId: string;

async function detalle() {
  const d = await obtenerContenido(db, tenantId, contentId);
  if (!d) throw new Error("sin contenido");
  return d;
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
    fuente: "claude-code",
    titulo: "Tema",
    que_hice: "x",
    canales: ["linkedin"],
    no_mencionar: ["ACME"],
  });
  if (!r.ok) throw new Error();
  await registrarAporte(db, tenantId, r.brief);
  await procesarAporte(db, redactor, (await tomarSiguienteAporte(db))!);
  const [c] = await db.select().from(contents);
  contentId = c!.id;
});

describe("aprobación ligada a versión y hash", () => {
  it("aprobar la última versión con su hash deja una aprobación vigente", async () => {
    const v1 = (await detalle()).versiones[0]!;
    await aprobarVersion(db, tenantId, { versionId: v1.id, hash: v1.hash, actor: "yo" });
    const vigente = await aprobacionVigente(db, tenantId, contentId);
    expect(vigente?.versionId).toBe(v1.id);
    expect((await detalle()).content.estado).toBe("APPROVED");
  });

  it("editar después de aprobar invalida la aprobación: v1 aprobada no autoriza v2", async () => {
    const v1 = (await detalle()).versiones[0]!;
    await aprobarVersion(db, tenantId, { versionId: v1.id, hash: v1.hash, actor: "yo" });
    const v2 = await editarContenido(db, tenantId, {
      contentId,
      baseVersionId: v1.id,
      borrador: { ...base, cuerpo: "Texto corregido." },
      actor: "yo",
    });
    expect(v2.numero).toBe(2);
    expect(v2.autor).toBe("HUMANO");
    expect(await aprobacionVigente(db, tenantId, contentId)).toBeNull();
    expect((await detalle()).content.estado).toBe("PENDING_APPROVAL");
    // Intentar reutilizar la aprobación de v1 no sirve.
    expect(await codigo(aprobarVersion(db, tenantId, { versionId: v1.id, hash: v1.hash, actor: "yo" }))).toBe("CONFLICTO");
  });

  it("editar sin imagen se acepta (contenidos previos); si el formato la necesita, lo bloquea la revisión", async () => {
    const v1 = (await detalle()).versiones[0]!;
    const { imagen: _sin, ...sinImagen } = base;
    const v2 = await editarContenido(db, tenantId, { contentId, baseVersionId: v1.id, borrador: sinImagen, actor: "yo" });
    expect(v2.numero).toBe(2);
    expect(v2.revision.bloqueantes.join(" ")).toMatch(/imagen/);
    expect((await detalle()).content.estado).toBe("CHANGES_REQUESTED");
  });

  it("rechaza aprobar con un hash distinto al revisado", async () => {
    const v1 = (await detalle()).versiones[0]!;
    expect(await codigo(aprobarVersion(db, tenantId, { versionId: v1.id, hash: "otro", actor: "yo" }))).toBe("HASH_DISTINTO");
    expect(await aprobacionVigente(db, tenantId, contentId)).toBeNull();
  });

  it("una edición con bloqueantes queda CHANGES_REQUESTED y no se puede aprobar", async () => {
    const v1 = (await detalle()).versiones[0]!;
    const v2 = await editarContenido(db, tenantId, {
      contentId,
      baseVersionId: v1.id,
      borrador: { ...base, cuerpo: "Como hicimos en ACME..." },
      actor: "yo",
    });
    expect(v2.revision.bloqueantes).toHaveLength(1);
    expect((await detalle()).content.estado).toBe("CHANGES_REQUESTED");
    expect(await codigo(aprobarVersion(db, tenantId, { versionId: v2.id, hash: v2.hash, actor: "yo" }))).toBe("NO_APROBABLE");
  });

  it("una versión rechazada nunca queda vigente ni se puede aprobar sin una versión nueva", async () => {
    const v1 = (await detalle()).versiones[0]!;
    await rechazarVersion(db, tenantId, { versionId: v1.id, hash: v1.hash, actor: "yo", nota: "No me convence" });
    expect(await aprobacionVigente(db, tenantId, contentId)).toBeNull();
    expect(await codigo(aprobarVersion(db, tenantId, { versionId: v1.id, hash: v1.hash, actor: "yo" }))).toBe("NO_APROBABLE");
    // Editar un rechazado crea v2 aprobable.
    const v2 = await editarContenido(db, tenantId, {
      contentId,
      baseVersionId: v1.id,
      borrador: { ...base, cuerpo: "Otro enfoque." },
      actor: "yo",
    });
    await aprobarVersion(db, tenantId, { versionId: v2.id, hash: v2.hash, actor: "yo" });
    expect((await aprobacionVigente(db, tenantId, contentId))?.versionId).toBe(v2.id);
  });

  it("detecta ediciones concurrentes (concurrencia optimista)", async () => {
    const v1 = (await detalle()).versiones[0]!;
    await editarContenido(db, tenantId, { contentId, baseVersionId: v1.id, borrador: { ...base, cuerpo: "A" }, actor: "yo" });
    expect(
      await codigo(editarContenido(db, tenantId, { contentId, baseVersionId: v1.id, borrador: { ...base, cuerpo: "B" }, actor: "yo" })),
    ).toBe("CONFLICTO");
  });

  it("dos aprobaciones simultáneas de la misma versión registran una sola", async () => {
    const v1 = (await detalle()).versiones[0]!;
    const res = await Promise.all(
      [1, 2, 3].map(() => codigo(aprobarVersion(db, tenantId, { versionId: v1.id, hash: v1.hash, actor: "yo" }))),
    );
    expect(res.filter((r) => r === "OK")).toHaveLength(1);
    expect((await detalle()).decisiones).toHaveLength(1);
  });

  it("otro tenant no puede ver ni aprobar el contenido", async () => {
    const v1 = (await detalle()).versiones[0]!;
    const [otro] = await db.insert(tenants).values({ slug: "otro", nombre: "Otro" }).returning();
    expect(await obtenerContenido(db, otro!.id, contentId)).toBeNull();
    expect(await codigo(aprobarVersion(db, otro!.id, { versionId: v1.id, hash: v1.hash, actor: "x" }))).toBe("NO_ENCONTRADO");
    const [c] = await db.select().from(contents).where(eq(contents.id, contentId));
    expect(c!.estado).toBe("PENDING_APPROVAL");
  });
});
