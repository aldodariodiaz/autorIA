import { ETIQUETA_CATEGORIA } from "@autoria/contracts";
import { categoriasRepetidas, listarCalendario } from "@autoria/core";
import Link from "next/link";
import { db } from "@/lib/db";
import { ETIQUETA_PUBLICACION, fechaEn, nombreCanal } from "@/lib/formato";
import { sesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";

export default async function Calendario() {
  const { tenantId } = await sesion();
  const filas = await listarCalendario(db(), tenantId);
  const proximas = filas.filter((f) => f.estado !== "PUBLISHED");
  const publicadas = filas.filter((f) => f.estado === "PUBLISHED").reverse();
  const repetidas = categoriasRepetidas(proximas);
  const ahora = Date.now();

  return (
    <main>
      <p>
        <Link href="/">← Inicio</Link>
      </p>
      <h1>Calendario</h1>

      <h2>Próximas ({proximas.length})</h2>
      {proximas.length === 0 ? (
        <p className="vacio">Nada programado. Aprobá un borrador para ponerle fecha.</p>
      ) : (
        <ul>
          {proximas.map((f) => (
            <li key={f.id} className={f.programadaPara.getTime() < ahora ? "vencida" : undefined}>
              <small>
                <strong>{fechaEn(f.programadaPara, f.zonaHoraria)}</strong> · {nombreCanal(f.canal)} ·{" "}
                {ETIQUETA_PUBLICACION[f.estado]}
                {f.categoria ? ` · ${ETIQUETA_CATEGORIA[f.categoria]}` : ""}
              </small>
              <br />
              <Link href={`/contenidos/${f.contentId}`}>{f.titulo}</Link>
              {repetidas.has(f.id) && (
                <div className="nota">Misma categoría que la anterior de {f.perfil}: considerá intercalar otro tema.</div>
              )}
            </li>
          ))}
        </ul>
      )}

      <h2>Publicadas (últimos 30 días)</h2>
      {publicadas.length === 0 ? (
        <p className="vacio">Todavía nada.</p>
      ) : (
        <ul>
          {publicadas.map((f) => (
            <li key={f.id}>
              <small>
                {fechaEn(f.publicadaEn!, f.zonaHoraria)} · {nombreCanal(f.canal)}
                {f.categoria ? ` · ${ETIQUETA_CATEGORIA[f.categoria]}` : ""}
                {f.url ? (
                  <>
                    {" "}
                    · <a href={f.url}>ver</a>
                  </>
                ) : null}
              </small>
              <br />
              <Link href={`/contenidos/${f.contentId}`}>{f.titulo}</Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
