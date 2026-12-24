import { ETIQUETA_CATEGORIA } from "@autoria/contracts";
import type { listarCalendario } from "@autoria/core";
import Link from "next/link";
import { diaEn, ETIQUETA_PUBLICACION, horaEn, nombreCanal, partesDia } from "@/lib/formato";
import { IconoCategoria, temaCategoria, fondoCategoria } from "@/lib/icono-categoria";

export type Fila = Awaited<ReturnType<typeof listarCalendario>>[number];
export type Item = { fila: Fila; cuando: Date };

/** Agrupa por día (en la zona de cada perfil), conservando el orden recibido. */
function porDia(items: Item[]) {
  const grupos = new Map<string, Item[]>();
  for (const it of items) {
    const k = diaEn(it.cuando, it.fila.zonaHoraria);
    grupos.set(k, [...(grupos.get(k) ?? []), it]);
  }
  return [...grupos.entries()];
}

export function Agenda({
  items,
  vacio,
  hoy,
  manana,
  ahora,
  repetidas,
}: {
  items: Item[];
  vacio: string;
  hoy: string;
  manana: string;
  ahora: number;
  repetidas?: Set<string>;
}) {
  if (!items.length) return <p className="vacio">{vacio}</p>;
  return (
    <div className="agenda">
      {porDia(items).map(([clave, del]) => {
        const p = partesDia(del[0]!.cuando, del[0]!.fila.zonaHoraria);
        const relativo = clave === hoy ? "Hoy" : clave === manana ? "Mañana" : null;
        return (
          <section key={clave} className={`dia${clave === hoy ? " hoy" : ""}`}>
            <div className="dia-fecha">
              <span className="dia-numero">{p.numero}</span>
              <span className="dia-texto">
                <strong>{relativo ?? p.semana}</strong>
                <span>{relativo ? `${p.semana} · ${p.mes}` : p.mes}</span>
              </span>
            </div>
            <ul className="dia-items">
              {del.map(({ fila: f, cuando }) => {
                const vencida = f.estado === "SCHEDULED" && cuando.getTime() < ahora;
                return (
                  <li key={f.id} className={`agenda-item ${f.canal} tema-${temaCategoria(f.categoria)}${vencida ? " vencida" : ""}`} style={{ background: fondoCategoria(f.categoria) }}>
                    <span className="agenda-hora">{horaEn(cuando, f.zonaHoraria)}</span>
                    <div className="agenda-cuerpo">
                      <div className="agenda-meta">
                        <span className="ficha-canal">{nombreCanal(f.canal)}</span>
                        <span className={`chip ${vencida ? "VENCIDA" : f.estado}`}>{vencida ? "Vencida" : ETIQUETA_PUBLICACION[f.estado]}</span>
                        {f.categoria && <span className="agenda-categoria">{ETIQUETA_CATEGORIA[f.categoria]}</span>}
                      </div>
                      <Link href={`/contenidos/${f.contentId}`} className="agenda-titulo">
                        {f.titulo}
                      </Link>
                      {repetidas?.has(f.id) && (
                        <div className="nota">Misma categoría que la anterior de {f.perfil}: considerá intercalar otro tema.</div>
                      )}
                    </div>
                    <div className="agenda-lado">
                      <span className="agenda-icono">
                        <IconoCategoria categoria={f.categoria} />
                      </span>
                      {f.url && (
                        <a href={f.url} className="agenda-ver" target="_blank" rel="noreferrer">
                          Ver ↗
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
