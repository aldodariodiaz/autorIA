import { editorialProfiles, type Db, type EditorialProfile, type Horario } from "@autoria/db";
import { and, asc, eq } from "drizzle-orm";
import { ErrorDominio } from "./aprobacion.ts";

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Perfiles activos del tenant con sus horarios semanales. */
export async function listarPerfiles(
  db: Db,
  tenantId: string,
): Promise<Pick<EditorialProfile, "id" | "nombre" | "canal" | "zonaHoraria" | "horarios">[]> {
  return db
    .select({
      id: editorialProfiles.id,
      nombre: editorialProfiles.nombre,
      canal: editorialProfiles.canal,
      zonaHoraria: editorialProfiles.zonaHoraria,
      horarios: editorialProfiles.horarios,
    })
    .from(editorialProfiles)
    .where(and(eq(editorialProfiles.tenantId, tenantId), eq(editorialProfiles.estado, "ACTIVE")))
    .orderBy(asc(editorialProfiles.canal));
}

/**
 * Reemplaza los horarios semanales de un perfil (un horario por día; dia 0 = domingo … 6 = sábado).
 * Solo afecta las fechas que se sugieran de acá en más: no mueve lo ya programado.
 */
export async function actualizarHorarios(db: Db, tenantId: string, profileId: string, horarios: Horario[]): Promise<Horario[]> {
  const dias = new Set<number>();
  for (const h of horarios) {
    if (!Number.isInteger(h.dia) || h.dia < 0 || h.dia > 6) throw new ErrorDominio("INVALIDO", "Día inválido");
    if (!HORA.test(h.hora)) throw new ErrorDominio("INVALIDO", `Horario inválido: ${h.hora} (usá HH:MM)`);
    if (dias.has(h.dia)) throw new ErrorDominio("INVALIDO", "Hay dos horarios para el mismo día");
    dias.add(h.dia);
  }
  // Orden de semana empezando el lunes, para leerlos tal como se cargan.
  const orden = [...horarios].sort((a, b) => ((a.dia + 6) % 7) - ((b.dia + 6) % 7));
  const r = await db
    .update(editorialProfiles)
    .set({ horarios: orden })
    .where(and(eq(editorialProfiles.tenantId, tenantId), eq(editorialProfiles.id, profileId)))
    .returning({ id: editorialProfiles.id });
  if (!r.length) throw new ErrorDominio("NO_ENCONTRADO", "Perfil inexistente");
  return orden;
}
