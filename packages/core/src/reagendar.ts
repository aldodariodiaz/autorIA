import type { Categoria } from "@autoria/contracts";
import { contents, editorialProfiles, knowledgeItems, publications, type Db } from "@autoria/db";
import { and, asc, desc, eq, gt } from "drizzle-orm";
import { aprobarVersion } from "./aprobacion.ts";

/**
 * Reagendar por categoría: reordena las publicaciones programadas de cada perfil entre los MISMOS
 * horarios para que no salgan seguidas dos de la misma categoría. Solo propone: aplicar es una
 * reaprobación humana de cada fecha nueva (la aprobación incluye la ventana).
 */

/** No se mueve lo que sale en menos de esto (el worker podría estar por tomarlo). */
export const MARGEN_REAGENDA_MS = 30 * 60_000;

type ConCategoria = { categoria: Categoria | null };

/** Cantidad de pares seguidos con la misma categoría (sin categoría no cuenta como repetición). */
export function repeticiones(items: ConCategoria[], previa: Categoria | null = null): number {
  let n = 0;
  let anterior = previa;
  for (const it of items) {
    if (it.categoria && it.categoria === anterior) n++;
    anterior = it.categoria;
  }
  return n;
}

/**
 * Orden que separa categorías iguales. En cada lugar elige, entre las categorías distintas de la
 * anterior, la que más pendientes tiene (así no quedan amontonadas al final); dentro de una categoría
 * respeta el orden original. Determinístico.
 */
export function ordenarPorCategoria<T extends ConCategoria>(items: T[], previa: Categoria | null = null): T[] {
  const pendientes = [...items];
  const resultado: T[] = [];
  let anterior = previa;
  const clave = (c: Categoria | null) => c ?? "";
  while (pendientes.length) {
    const cuenta = new Map<string, number>();
    for (const p of pendientes) cuenta.set(clave(p.categoria), (cuenta.get(clave(p.categoria)) ?? 0) + 1);
    let elegido = -1;
    for (let i = 0; i < pendientes.length; i++) {
      const c = pendientes[i]!.categoria;
      if (c && c === anterior) continue;
      if (elegido === -1 || cuenta.get(clave(c))! > cuenta.get(clave(pendientes[elegido]!.categoria))!) elegido = i;
    }
    if (elegido === -1) elegido = 0; // solo queda la misma categoría: inevitable
    const [it] = pendientes.splice(elegido, 1);
    resultado.push(it!);
    anterior = it!.categoria;
  }
  return resultado;
}

export type FilaReagenda = {
  publicationId: string;
  contentId: string;
  titulo: string;
  categoria: Categoria | null;
  desde: Date;
  hasta: Date;
};

export type PropuestaPerfil = {
  profileId: string;
  perfil: string;
  canal: "linkedin" | "instagram";
  zonaHoraria: string;
  antes: number;
  despues: number;
  /** En el orden de los horarios. Si `despues >= antes`, no se propone ningún cambio. */
  filas: FilaReagenda[];
};

async function categoriaPublicadaAntes(db: Db, tenantId: string, profileId: string): Promise<Categoria | null> {
  const [f] = await db
    .select({ categoria: knowledgeItems.categoria })
    .from(publications)
    .innerJoin(contents, and(eq(contents.tenantId, publications.tenantId), eq(contents.id, publications.contentId)))
    .innerJoin(knowledgeItems, and(eq(knowledgeItems.tenantId, contents.tenantId), eq(knowledgeItems.id, contents.knowledgeItemId)))
    .where(and(eq(publications.tenantId, tenantId), eq(publications.profileId, profileId), eq(publications.estado, "PUBLISHED")))
    .orderBy(desc(publications.publicadaEn))
    .limit(1);
  return f?.categoria ?? null;
}

/** Propuesta por perfil con las publicaciones programadas que todavía se pueden mover. */
export async function proponerReagenda(db: Db, tenantId: string, ahora = new Date()): Promise<PropuestaPerfil[]> {
  const filas = await db
    .select({
      publicationId: publications.id,
      contentId: publications.contentId,
      profileId: publications.profileId,
      canal: publications.canal,
      perfil: editorialProfiles.nombre,
      zonaHoraria: editorialProfiles.zonaHoraria,
      titulo: knowledgeItems.titulo,
      categoria: knowledgeItems.categoria,
      programadaPara: publications.programadaPara,
    })
    .from(publications)
    .innerJoin(contents, and(eq(contents.tenantId, publications.tenantId), eq(contents.id, publications.contentId)))
    .innerJoin(knowledgeItems, and(eq(knowledgeItems.tenantId, contents.tenantId), eq(knowledgeItems.id, contents.knowledgeItemId)))
    .innerJoin(editorialProfiles, and(eq(editorialProfiles.tenantId, publications.tenantId), eq(editorialProfiles.id, publications.profileId)))
    .where(
      and(
        eq(publications.tenantId, tenantId),
        eq(publications.estado, "SCHEDULED"),
        gt(publications.programadaPara, new Date(ahora.getTime() + MARGEN_REAGENDA_MS)),
      ),
    )
    .orderBy(asc(publications.programadaPara), asc(publications.id));

  const porPerfil = new Map<string, typeof filas>();
  for (const f of filas) porPerfil.set(f.profileId, [...(porPerfil.get(f.profileId) ?? []), f]);

  const propuestas: PropuestaPerfil[] = [];
  for (const [profileId, del] of porPerfil) {
    const previa = await categoriaPublicadaAntes(db, tenantId, profileId);
    const horarios = del.map((f) => f.programadaPara);
    const orden = ordenarPorCategoria(del, previa);
    const antes = repeticiones(del, previa);
    const despues = repeticiones(orden, previa);
    const mejora = despues < antes;
    const elegido = mejora ? orden : del;
    propuestas.push({
      profileId,
      perfil: del[0]!.perfil,
      canal: del[0]!.canal,
      zonaHoraria: del[0]!.zonaHoraria,
      antes,
      despues: mejora ? despues : antes,
      filas: elegido.map((f, i) => ({
        publicationId: f.publicationId,
        contentId: f.contentId,
        titulo: f.titulo,
        categoria: f.categoria,
        desde: f.programadaPara,
        hasta: horarios[i]!,
      })),
    });
  }
  return propuestas;
}

export type CambioReagenda = { publicationId: string; desde: Date; hasta: Date };

/**
 * Aplica los cambios confirmados por la persona: cada uno es una reaprobación de la misma versión con
 * la fecha nueva (cancela la publicación anterior y crea otra). Antes verifica que el calendario no
 * haya cambiado desde la propuesta; si cambió, no aplica nada.
 */
export async function aplicarReagenda(
  db: Db,
  tenantId: string,
  cambios: CambioReagenda[],
  actor: string,
  ahora = new Date(),
): Promise<{ aplicadas: number; errores: string[] }> {
  const actuales = [];
  for (const c of cambios) {
    const [p] = await db
      .select()
      .from(publications)
      .where(and(eq(publications.tenantId, tenantId), eq(publications.id, c.publicationId)));
    const vigente =
      p &&
      p.estado === "SCHEDULED" &&
      p.programadaPara.getTime() === c.desde.getTime() &&
      c.hasta.getTime() > ahora.getTime() + MARGEN_REAGENDA_MS &&
      p.programadaPara.getTime() > ahora.getTime() + MARGEN_REAGENDA_MS;
    if (!vigente) return { aplicadas: 0, errores: ["El calendario cambió desde la propuesta: generala de nuevo."] };
    actuales.push({ p, hasta: c.hasta });
  }
  let aplicadas = 0;
  const errores: string[] = [];
  for (const { p, hasta } of actuales) {
    if (p.programadaPara.getTime() === hasta.getTime()) continue;
    try {
      await aprobarVersion(db, tenantId, {
        versionId: p.versionId,
        hash: p.hash,
        actor,
        nota: "Reagendado por categoría",
        programadaPara: hasta,
      });
      aplicadas++;
    } catch (e) {
      errores.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { aplicadas, errores };
}
