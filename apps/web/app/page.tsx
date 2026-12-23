import { CATEGORIAS, ETIQUETA_CATEGORIA, type Categoria } from "@autoria/contracts";
import { listarCalendario, listarContenidos } from "@autoria/core";
import { listarAportes } from "@autoria/db";
import Link from "next/link";
import { db } from "@/lib/db";
import { ETIQUETA_APORTE, ETIQUETA_ESTADO, ETIQUETA_PUBLICACION, fecha, fechaEn, nombreCanal } from "@/lib/formato";
import { sesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";

const etiqueta = (c: Categoria | null) => (c ? ETIQUETA_CATEGORIA[c] : "Sin categoría");

/** Etiquetas cortas para el chip de la ficha. */
const CHIP: Partial<Record<string, string>> = { PENDING_APPROVAL: "Por aprobar", CHANGES_REQUESTED: "Con cambios" };

const VISTAS = [
  { id: "revisar", nombre: "Para revisar" },
  { id: "programar", nombre: "Para programar" },
  { id: "programadas", nombre: "Programadas" },
  { id: "publicadas", nombre: "Publicadas" },
  { id: "aportes", nombre: "Aportes" },
] as const;
type Vista = (typeof VISTAS)[number]["id"];

type Ficha = {
  id: string;
  href: string;
  canal: "linkedin" | "instagram";
  titulo: string;
  categoria: Categoria | null;
  estado: string;
  clase: string;
  pie: string;
};

function Fichas({ fichas, vacio }: { fichas: Ficha[]; vacio: string }) {
  if (!fichas.length) return <p className="vacio">{vacio}</p>;
  return (
    <div className="fichas">
      {fichas.map((f) => (
        <Link key={f.id} href={f.href} className={`ficha ${f.canal}`}>
          <div className="ficha-cabeza">
            <span className="ficha-canal">{nombreCanal(f.canal)}</span>
            <span className={`chip ${f.clase}`}>{f.estado}</span>
          </div>
          <strong className="ficha-titulo">{f.titulo}</strong>
          <div className="ficha-pie">
            <span>{etiqueta(f.categoria)}</span>
            <span>{f.pie}</span>
          </div>
        </Link>
      ))}
    </div>
  );
}

export default async function Inicio({ searchParams }: { searchParams: Promise<{ vista?: string; categoria?: string }> }) {
  const q = await searchParams;
  const vista: Vista = VISTAS.some((v) => v.id === q.vista) ? (q.vista as Vista) : "revisar";
  const filtro = (CATEGORIAS as readonly string[]).includes(q.categoria ?? "") ? (q.categoria as Categoria) : null;
  const { tenantId } = await sesion();

  const [contenidos, calendario] = await Promise.all([listarContenidos(db(), tenantId), listarCalendario(db(), tenantId)]);
  const activas = calendario.filter((f) => f.estado !== "PUBLISHED");
  const conFecha = new Set(activas.map((f) => f.contentId));
  const publicadaDe = new Map(calendario.filter((f) => f.estado === "PUBLISHED").map((f) => [f.contentId, f]));

  const deContenido = (c: (typeof contenidos)[number], pie: string): Ficha => ({
    id: c.id,
    href: `/contenidos/${c.id}`,
    canal: c.canal,
    titulo: c.titulo,
    categoria: c.categoria,
    estado: CHIP[c.estado] ?? ETIQUETA_ESTADO[c.estado],
    clase: c.estado,
    pie,
  });

  const revisar = contenidos
    .filter((c) => c.estado === "PENDING_APPROVAL" || c.estado === "CHANGES_REQUESTED")
    .map((c) => deContenido(c, fecha.format(c.actualizado)));
  const programar = contenidos
    .filter((c) => c.estado === "APPROVED" && !conFecha.has(c.id))
    .map((c) => ({ ...deContenido(c, "sin fecha"), estado: "Sin fecha", clase: "SIN_FECHA" }));
  const programadas: Ficha[] = activas.map((f) => ({
    id: f.id,
    href: `/contenidos/${f.contentId}`,
    canal: f.canal,
    titulo: f.titulo,
    categoria: f.categoria,
    estado: ETIQUETA_PUBLICACION[f.estado],
    clase: f.estado,
    pie: fechaEn(f.programadaPara, f.zonaHoraria),
  }));
  const publicadas = contenidos
    .filter((c) => c.estado === "PUBLISHED")
    .map((c) => {
      const p = publicadaDe.get(c.id);
      return deContenido(c, p?.publicadaEn ? fechaEn(p.publicadaEn, p.zonaHoraria) : fecha.format(c.actualizado));
    });

  const cantidad: Record<Vista, number | null> = {
    revisar: revisar.length,
    programar: programar.length,
    programadas: programadas.length,
    publicadas: publicadas.length,
    aportes: null,
  };

  return (
    <main className="ancho">
      <header className="cabecera">
        <h1>
          Autor<span>IA</span>
        </h1>
        <nav className="nav">
          <Link href="/calendario">Calendario</Link>
          <Link href="/conexiones">Conexiones</Link>
          <Link href="/uso">Uso</Link>
        </nav>
      </header>

      <nav className="solapas">
        {VISTAS.map((v) => (
          <Link key={v.id} href={`/?vista=${v.id}`} className={vista === v.id ? "activa" : undefined}>
            {v.nombre}
            {cantidad[v.id] !== null && <span className="cuenta">{cantidad[v.id]}</span>}
          </Link>
        ))}
      </nav>

      {vista === "revisar" && <Fichas fichas={revisar} vacio="No hay borradores pendientes." />}
      {vista === "programar" && <Fichas fichas={programar} vacio="No hay contenidos aprobados sin fecha." />}
      {vista === "programadas" && <Fichas fichas={programadas} vacio="Nada programado. Aprobá un borrador para ponerle fecha." />}
      {vista === "publicadas" && <Fichas fichas={publicadas} vacio="Todavía no se publicó nada." />}
      {vista === "aportes" && <Aportes tenantId={tenantId} filtro={filtro} contenidos={contenidos} />}
    </main>
  );
}

async function Aportes({
  tenantId,
  filtro,
  contenidos,
}: {
  tenantId: string;
  filtro: Categoria | null;
  contenidos: Awaited<ReturnType<typeof listarContenidos>>;
}) {
  const todos = await listarAportes(db(), tenantId, { limite: filtro ? 200 : 30 });
  const aportes = filtro ? todos.filter((a) => a.categoria === filtro) : todos;
  return (
    <>
      <nav className="filtros">
        <Link href="/?vista=aportes" className={filtro ? undefined : "activo"}>
          Todas
        </Link>
        {CATEGORIAS.map((c) => (
          <Link key={c} href={`/?vista=aportes&categoria=${c}`} className={filtro === c ? "activo" : undefined}>
            {ETIQUETA_CATEGORIA[c]}
          </Link>
        ))}
      </nav>
      {aportes.length === 0 ? (
        <p className="vacio">No hay aportes{filtro ? " en esta categoría" : ""}. Mandá uno por Telegram o con /autoria.</p>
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
              <div className="aporte-canales">
                {contenidos
                  .filter((c) => c.aporteId === a.id)
                  .map((c) => (
                    <Link key={c.id} href={`/contenidos/${c.id}`} className={`etiqueta-canal ${c.canal}`}>
                      {nombreCanal(c.canal)}: {ETIQUETA_ESTADO[c.estado]}
                    </Link>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
