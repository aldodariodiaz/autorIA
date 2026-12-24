import { categoriasRepetidas, listarCalendario } from "@autoria/core";
import Link from "next/link";
import { db } from "@/lib/db";
import { diaEn } from "@/lib/formato";
import { sesion } from "@/lib/sesion";
import { Agenda } from "./agenda";

export const dynamic = "force-dynamic";

const VISTAS = [
  { id: "proximas", nombre: "Próximas" },
  { id: "publicadas", nombre: "Publicadas" },
] as const;
type Vista = (typeof VISTAS)[number]["id"];

export default async function Calendario({ searchParams }: { searchParams: Promise<{ vista?: string; aviso?: string }> }) {
  const q = await searchParams;
  const vista: Vista = VISTAS.some((v) => v.id === q.vista) ? (q.vista as Vista) : "proximas";
  const { tenantId } = await sesion();
  const filas = await listarCalendario(db(), tenantId);
  const proximas = filas.filter((f) => f.estado !== "PUBLISHED");
  const publicadas = filas.filter((f) => f.estado === "PUBLISHED").reverse();
  const repetidas = categoriasRepetidas(proximas);

  const ahora = Date.now();
  const zona = filas[0]?.zonaHoraria ?? "America/Argentina/Mendoza";
  const hoy = diaEn(new Date(ahora), zona);
  const manana = diaEn(new Date(ahora + 86_400_000), zona);
  const cantidad: Record<Vista, number> = { proximas: proximas.length, publicadas: publicadas.length };

  return (
    <main className="ancho">
      <div className="titulo-con-accion">
        <h1>Calendario</h1>
        <div className="botones-titulo">
          <Link href="/calendario/horarios" className="boton">
            Horarios
          </Link>
          {proximas.length > 1 && (
            <Link href="/calendario/reagendar" className="boton">
              Reagendar por categoría
            </Link>
          )}
        </div>
      </div>
      {q.aviso && <p className="aviso ok">{q.aviso}</p>}

      <nav className="solapas">
        {VISTAS.map((v) => (
          <Link key={v.id} href={`/calendario?vista=${v.id}`} className={vista === v.id ? "activa" : undefined}>
            {v.nombre}
            <span className="cuenta">{cantidad[v.id]}</span>
          </Link>
        ))}
      </nav>

      {vista === "proximas" && (
        <Agenda
          items={proximas.map((f) => ({ fila: f, cuando: f.programadaPara }))}
          vacio="Nada programado. Aprobá un borrador para ponerle fecha."
          {...{ hoy, manana, ahora, repetidas }}
        />
      )}
      {vista === "publicadas" && (
        <Agenda
          items={publicadas.map((f) => ({ fila: f, cuando: f.publicadaEn ?? f.programadaPara }))}
          vacio="Todavía no se publicó nada en los últimos 30 días."
          {...{ hoy, manana, ahora }}
        />
      )}
    </main>
  );
}
