import { inicioMesAr, resumenUso } from "@autoria/db";
import Link from "next/link";
import { db } from "@/lib/db";
import { nombreCanal } from "@/lib/formato";
import { sesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";

const OPERACION = { redactar: "Redactar borradores", extraer: "Ordenar texto libre", disenar: "Proponer imagen" } as const;
const n = new Intl.NumberFormat("es-AR");

export default async function Uso({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const anterior = (await searchParams).mes === "anterior";
  const { tenantId } = await sesion();
  const ahora = new Date();
  const desde = inicioMesAr(ahora, anterior ? -1 : 0);
  const hasta = inicioMesAr(ahora, anterior ? 0 : 1);
  const r = await resumenUso(db(), tenantId, desde, hasta);
  const totalPub = r.publicaciones.reduce((s, p) => s + p.cantidad, 0);
  const total = r.ia.reduce(
    (s, x) => ({ entrada: s.entrada + x.entrada, salida: s.salida + x.salida, cache: s.cache + x.cacheLectura + x.cacheEscritura }),
    { entrada: 0, salida: 0, cache: 0 },
  );
  const mes = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" }).format(desde)
    .replace(/^./, (c) => c.toUpperCase());

  return (
    <main className="ancho">
      <header className="cabecera">
        <h1>Uso</h1>
        <nav className="nav">
          <Link href="/">Inicio</Link>
          <Link href="/calendario">Calendario</Link>
          <Link href="/conexiones">Conexiones</Link>
        </nav>
      </header>
      <nav className="solapas">
        <Link href="/uso" className={anterior ? undefined : "activa"}>Este mes</Link>
        <Link href="/uso?mes=anterior" className={anterior ? "activa" : undefined}>Mes anterior</Link>
      </nav>

      <p className="meta">{mes}</p>
      <div className="tarjetas-uso">
        <div className="tarjeta-uso">
          <span>Publicaciones</span>
          <strong>{totalPub}</strong>
          <small>{r.publicaciones.map((p) => `${nombreCanal(p.canal)} ${p.cantidad}`).join(" · ") || "ninguna todavía"}</small>
        </div>
        <div className="tarjeta-uso">
          <span>Aportes procesados</span>
          <strong>{r.aportes}</strong>
          <small>con IA en el período</small>
        </div>
        <div className="tarjeta-uso">
          <span>Tokens de IA</span>
          <strong>{n.format(total.entrada + total.salida + total.cache)}</strong>
          <small>
            entrada {n.format(total.entrada)} · salida {n.format(total.salida)} · caché {n.format(total.cache)}
          </small>
        </div>
      </div>

      <h2>Consumo de IA por operación</h2>
      {r.ia.length === 0 ? (
        <p className="vacio">Sin consumo registrado en este período. El registro empezó el 23/12/2026.</p>
      ) : (
        <table className="tabla-uso">
          <thead>
            <tr>
              <th>Operación</th>
              <th>Llamadas</th>
              <th>Entrada</th>
              <th>Salida</th>
              <th>Caché leída</th>
              <th>Caché escrita</th>
            </tr>
          </thead>
          <tbody>
            {r.ia.map((x) => (
              <tr key={x.operacion}>
                <td>{OPERACION[x.operacion]}</td>
                <td>{n.format(x.llamadas)}</td>
                <td>{n.format(x.entrada)}</td>
                <td>{n.format(x.salida)}</td>
                <td>{n.format(x.cacheLectura)}</td>
                <td>{n.format(x.cacheEscritura)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="meta">Se cobra por publicación confirmada en cada red; lo que quedó sin confirmar o cancelado no cuenta.</p>
    </main>
  );
}
