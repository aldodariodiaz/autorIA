import type { Redactor } from "@autoria/ai";
import { validarBrief, type Borrador } from "@autoria/contracts";
import { contents, crearDb, editorialProfiles, publications, registrarAporte, sembrar } from "@autoria/db";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { aprobarVersion, obtenerContenido } from "../src/aprobacion.ts";
import { cambiarPublicacionAutomatica, guardarCuenta, tomarCuentasPorVencer } from "../src/cuentas.ts";
import { ErrorPublicacion } from "../src/linkedin.ts";
import { procesarAporte, tomarSiguienteAporte } from "../src/procesar.ts";
import { procesarPublicaciones, type DepsPublicacion, type Publicador } from "../src/publicador.ts";

const { db, pool } = crearDb(process.env.TEST_DATABASE_URL);
afterAll(() => pool.end());

const CLAVE = Buffer.alloc(32, 3).toString("base64");
const borrador: Borrador = {
  cuerpo: "Concepto.",
  hashtags: ["arquitectura"],
  placas: [],
  media_brief: "",
  imagen: { tipo: "frase", titulo: "Idea", subtitulo: "", carriles: [], columnas: [], destacado: "" },
  alt_text: "",
  afirmaciones: [],
  incertidumbres: [],
};
const redactor: Redactor = { redactar: async () => ({ borrador, modelo: "f", promptVersion: "t@1" }) };

let tenantId: string;
let contentId: string;
let profileId: string;
let avisos: string[];
let llamadas: number;

const deps = (publicador?: Publicador): DepsPublicacion => ({
  db,
  publicadores: publicador ? { linkedin: publicador } : {},
  clave: CLAVE,
  baseUrl: "https://autoria.example",
  notificar: async (t) => {
    avisos.push(t);
  },
});
const ok: Publicador = async (e) => {
  llamadas++;
  expect(e.accessToken).toBe("tok");
  return { externalId: "urn:li:share:5", url: "https://www.linkedin.com/feed/update/urn:li:share:5/" };
};
const estado = async () => (await db.select().from(publications))[0]!.estado;

async function conectar(automatica: boolean) {
  const c = await guardarCuenta(
    db,
    tenantId,
    { profileId, canal: "linkedin", autor: "urn:li:person:x", nombre: "Yo", accessToken: "tok", expiraEn: new Date(Date.now() + 30 * 86_400_000), scopes: "w_member_social" },
    CLAVE,
  );
  if (automatica) await cambiarPublicacionAutomatica(db, tenantId, c.id, true);
  return c;
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE tenants, users CASCADE`);
  ({ tenantId } = await sembrar(db, "owner@example.com"));
  const r = validarBrief({ autoria: 1, fuente: "telegram", titulo: "Tema", que_hice: "x", canales: ["linkedin"] });
  if (!r.ok) throw new Error();
  await registrarAporte(db, tenantId, r.brief);
  await procesarAporte(db, redactor, (await tomarSiguienteAporte(db))!);
  const [c] = await db.select().from(contents);
  contentId = c!.id;
  profileId = (await db.select().from(editorialProfiles).where(eq(editorialProfiles.canal, "linkedin")))[0]!.id;
  const v = (await obtenerContenido(db, tenantId, contentId))!.versiones[0]!;
  await aprobarVersion(db, tenantId, { versionId: v.id, hash: v.hash, actor: "yo", programadaPara: new Date(Date.now() + 60_000) });
  await db.execute(sql`UPDATE publications SET programada_para = now() - interval '1 minute'`);
  avisos = [];
  llamadas = 0;
});

describe("procesarPublicaciones", () => {
  it("sin cuenta conectada avisa para publicar a mano", async () => {
    await procesarPublicaciones(deps(ok));
    expect(llamadas).toBe(0);
    expect(await estado()).toBe("REMINDED");
    expect(avisos).toHaveLength(2);
  });

  it("con cuenta conectada pero sin activar la automática, también es manual", async () => {
    await conectar(false);
    await procesarPublicaciones(deps(ok));
    expect(llamadas).toBe(0);
    expect(await estado()).toBe("REMINDED");
  });

  it("con publicación automática publica una sola vez y avisa el link", async () => {
    await conectar(true);
    await procesarPublicaciones(deps(ok));
    await procesarPublicaciones(deps(ok));
    expect(llamadas).toBe(1);
    expect(await estado()).toBe("PUBLISHED");
    expect(avisos[0]).toContain("Publicado en LinkedIn");
    expect((await obtenerContenido(db, tenantId, contentId))!.content.estado).toBe("PUBLISHED");
  });

  it("error ambiguo: UNKNOWN y no reintenta", async () => {
    await conectar(true);
    const ambiguo: Publicador = async () => {
      llamadas++;
      throw new ErrorPublicacion("timeout", true);
    };
    await procesarPublicaciones(deps(ambiguo));
    await procesarPublicaciones(deps(ambiguo));
    expect(llamadas).toBe(1);
    expect(await estado()).toBe("UNKNOWN");
    expect(avisos[0]).toContain("No sé si se publicó");
  });

  it("rechazo de la red: pasa a manual con el motivo", async () => {
    await conectar(true);
    await procesarPublicaciones(
      deps(async () => {
        throw new ErrorPublicacion("LinkedIn 403", false);
      }),
    );
    expect(await estado()).toBe("REMINDED");
    expect(avisos[0]).toContain("No pude publicarlo automáticamente");
  });

  it("si la aprobación ya no está vigente, cancela sin publicar", async () => {
    await conectar(true);
    await db.update(contents).set({ estado: "PENDING_APPROVAL" });
    await procesarPublicaciones(deps(ok));
    expect(llamadas).toBe(0);
    expect(await estado()).toBe("CANCELLED");
  });
});

describe("vencimiento del token", () => {
  it("avisa una vez cuando faltan menos de 7 días", async () => {
    const c = await conectar(true);
    expect(await tomarCuentasPorVencer(db)).toHaveLength(0);
    await db.execute(sql`UPDATE social_accounts SET expira_en = now() + interval '3 days'`);
    expect((await tomarCuentasPorVencer(db)).map((x) => x.id)).toEqual([c.id]);
    expect(await tomarCuentasPorVencer(db)).toHaveLength(0);
  });
});
