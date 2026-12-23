import { costoUsd, inicioMesAr, resumenUso } from "@autoria/db";
import Link from "next/link";
import { db } from "@/lib/db";
import { nombreCanal } from "@/lib/formato";
import { sesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";

const OPERACION = { redactar: "Redactar borradores", extraer: "Ordenar texto libre", disenar: "Proponer imagen" } as const;
const n = new Intl.NumberFormat("es-AR");
const usd = (v: number) => `US$ ${v.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: v < 1 ? 3 : 2 })}`;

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
  const filas = r.ia.map((x) => ({ ...x, costo: costoUsd(x.modelo, x) }));
  const sinPrecio = filas.some((f) => f.costo === null);
  const costoTotal = filas.reduce((s, f) => s + (f.costo ?? 0), 0);
  const porAporte = r.aportes ? costoTotal / r.aportes : null;
  const mes = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" }).format(desde)
    .replace(/^./, (c) => c.toUpperCase());

  return (
    <main className="ancho">
      <h1>Uso</h1>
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
          <span>Lo que te costó la IA</span>
          <strong>{usd(costoTotal)}</strong>
          <small>
            {porAporte !== null ? `${usd(porAporte)} por aporte (≈ 2 publicaciones)` : "sin aportes en el período"}
            {sinPrecio ? " · hay un modelo sin precio cargado" : ""}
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
              <th>Modelo</th>
              <th>Llamadas</th>
              <th>Entrada</th>
              <th>Salida</th>
              <th>Caché leída</th>
              <th>Caché escrita</th>
              <th>Costo</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((x) => (
              <tr key={`${x.operacion}-${x.modelo}`}>
                <td>{OPERACION[x.operacion]}</td>
                <td>{x.modelo}</td>
                <td>{n.format(x.llamadas)}</td>
                <td>{n.format(x.entrada)}</td>
                <td>{n.format(x.salida)}</td>
                <td>{n.format(x.cacheLectura)}</td>
                <td>{n.format(x.cacheEscritura)}</td>
                <td>{x.costo === null ? "sin precio" : usd(x.costo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="meta">
        Es lo que te cobra Anthropic por estas llamadas, calculado con su lista de precios oficial ({n.format(total.entrada + total.salida + total.cache)} tokens en el
        período). Puede diferir un poco de la factura por redondeos o descuentos.
      </p>
    </main>
  );
}
