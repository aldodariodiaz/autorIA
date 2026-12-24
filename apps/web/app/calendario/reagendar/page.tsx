import { ETIQUETA_CATEGORIA } from "@autoria/contracts";
import { proponerReagenda } from "@autoria/core";
import Link from "next/link";
import { db } from "@/lib/db";
import { fechaEn, nombreCanal } from "@/lib/formato";
import { sesion } from "@/lib/sesion";
import { aplicar } from "./actions";

export const dynamic = "force-dynamic";

export default async function Reagendar({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { tenantId } = await sesion();
  const propuestas = await proponerReagenda(db(), tenantId);
  const cambios = propuestas.flatMap((p) =>
    p.cambia
      ? p.filas
          .filter((f) => f.desde.getTime() !== f.hasta.getTime())
          .map((f) => ({ publicationId: f.publicationId, desde: f.desde.toISOString(), hasta: f.hasta.toISOString() }))
      : [],
  );

  return (
    <main className="ancho">
      <h1>Reagendar</h1>
      <p className="meta">
        Reparto tus publicaciones programadas en los próximos <Link href="/calendario/horarios">horarios</Link> libres de cada
        red (uno por día) y las ordeno para que no salgan seguidas dos de la misma categoría. Tengo en cuenta la última que ya
        se publicó. No muevo lo que sale en menos de media hora.
      </p>
      {error && <p className="aviso error">{error}</p>}

      {propuestas.length === 0 && <p className="vacio">No hay publicaciones programadas que se puedan mover.</p>}
      {propuestas.map((p) => {
        const mejora = p.despues < p.antes;
        const nota = [
          mejora
            ? `Categorías seguidas repetidas: ${p.antes} ahora → ${p.despues} con la propuesta.`
            : p.antes === 0
              ? "Las categorías ya están intercaladas."
              : `Hay ${p.antes} repetición${p.antes === 1 ? "" : "es"} de categoría que no se puede evitar.`,
          p.segunHorarios ? "" : "Esta red no tiene horarios configurados: uso las mismas fechas.",
          p.cambia ? "" : "No hace falta mover nada.",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <section key={p.profileId} className={`reagenda ${p.canal}`}>
            <h2>
              {nombreCanal(p.canal)} · {p.perfil}
            </h2>
            <p className="meta">{nota}</p>
            <ul className="reagenda-filas">
              {p.filas.map((f) => {
                const mueve = p.cambia && f.desde.getTime() !== f.hasta.getTime();
                return (
                  <li key={f.publicationId} className={mueve ? "mueve" : undefined}>
                    <span className="reagenda-hora">{fechaEn(p.cambia ? f.hasta : f.desde, p.zonaHoraria)}</span>
                    <span className={`chip ${f.categoria ? "categoria" : ""}`}>{f.categoria ? ETIQUETA_CATEGORIA[f.categoria] : "Sin categoría"}</span>
                    <Link href={`/contenidos/${f.contentId}`}>{f.titulo}</Link>
                    {mueve && <small className="reagenda-antes">antes: {fechaEn(f.desde, p.zonaHoraria)}</small>}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <div className="acciones">
        {cambios.length > 0 ? (
          <form action={aplicar}>
            <input type="hidden" name="cambios" value={JSON.stringify(cambios)} />
            <button className="primario">Aplicar ({cambios.length} cambio{cambios.length === 1 ? "" : "s"})</button>
          </form>
        ) : null}
        <Link href="/calendario">Volver al calendario</Link>
      </div>
      {cambios.length > 0 && (
        <p className="meta">Al aplicar, cada fecha nueva queda registrada como una aprobación tuya de la misma versión del contenido.</p>
      )}
    </main>
  );
}
