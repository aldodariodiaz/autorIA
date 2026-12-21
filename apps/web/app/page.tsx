import { CATEGORIAS, ETIQUETA_CATEGORIA, type Categoria } from "@autoria/contracts";
import { listarCalendario, listarContenidos } from "@autoria/core";
import { listarAportes } from "@autoria/db";
import Link from "next/link";
import { db } from "@/lib/db";
import { ETIQUETA_APORTE, ETIQUETA_ESTADO, fecha, fechaEn, nombreCanal } from "@/lib/formato";
import { sesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";

const etiqueta = (c: Categoria | null) => (c ? ETIQUETA_CATEGORIA[c] : "Sin categoría");

export default async function Inicio({ searchParams }: { searchParams: Promise<{ categoria?: string }> }) {
  const { categoria } = await searchParams;
  const filtro = (CATEGORIAS as readonly string[]).includes(categoria ?? "") ? (categoria as Categoria) : null;
  const { tenantId } = await sesion();
  const todos = await listarAportes(db(), tenantId, { limite: filtro ? 200 : 20 });
  const aportes = filtro ? todos.filter((a) => a.categoria === filtro) : todos;
  const proximas = (await listarCalendario(db(), tenantId)).filter((f) => f.estado !== "PUBLISHED").slice(0, 3);
  const contenidos = await listarContenidos(db(), tenantId, { aporteIds: aportes.map((a) => a.id) });
  const pendientes = contenidos.filter((c) => c.estado === "PENDING_APPROVAL" || c.estado === "CHANGES_REQUESTED");

  return (
    <main>
      <h1>
        Autor<span>IA</span>
      </h1>
      <nav className="nav">
        <Link href="/calendario">Calendario</Link>
        <Link href="/conexiones">Conexiones</Link>
      </nav>

      {proximas.length > 0 && (
        <>
          <h2>Próximas publicaciones</h2>
          <ul>
            {proximas.map((f) => (
              <li key={f.id}>
                <small>
                  {fechaEn(f.programadaPara, f.zonaHoraria)} · {nombreCanal(f.canal)}
                </small>
                <br />
                <Link href={`/contenidos/${f.contentId}`}>{f.titulo}</Link>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>Para revisar ({pendientes.length})</h2>
      {pendientes.length === 0 ? (
        <p className="vacio">No hay borradores pendientes.</p>
      ) : (
        <ul>
          {pendientes.map((c) => (
            <li key={c.id}>
              <Link href={`/contenidos/${c.id}`}>
                <strong>{c.titulo}</strong>
              </Link>
              <br />
              <small>
                {nombreCanal(c.canal)} · {etiqueta(c.categoria)} ·{" "}
                <span className={`estado ${c.estado}`}>{ETIQUETA_ESTADO[c.estado]}</span>
              </small>
            </li>
          ))}
        </ul>
      )}

      <h2>{filtro ? `Aportes: ${ETIQUETA_CATEGORIA[filtro]}` : "Aportes recientes"}</h2>
      <nav className="filtros">
        <Link href="/" className={filtro ? undefined : "activo"}>
          Todas
        </Link>
        {CATEGORIAS.map((c) => (
          <Link key={c} href={`/?categoria=${c}`} className={filtro === c ? "activo" : undefined}>
            {ETIQUETA_CATEGORIA[c]}
          </Link>
        ))}
      </nav>
      {aportes.length === 0 ? (
        <p className="vacio">Todavía no hay aportes. Mandá uno con /autoria desde Claude Code.</p>
      ) : (
        <ul>
          {aportes.map((a) => (
            <li key={a.id}>
              <strong>{a.titulo}</strong>
              <br />
              <small>
                {a.fuente} · {etiqueta(a.categoria)} · {ETIQUETA_APORTE[a.estado]} · {fecha.format(a.recibidoEn)}
                {a.ultimoError ? ` · ${a.ultimoError.slice(0, 120)}` : ""}
              </small>
              {contenidos
                .filter((c) => c.aporteId === a.id)
                .map((c) => (
                  <div key={c.id}>
                    <small>
                      →{" "}
                      <Link href={`/contenidos/${c.id}`}>
                        {nombreCanal(c.canal)}: {ETIQUETA_ESTADO[c.estado]}
                      </Link>
                    </small>
                  </div>
                ))}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
