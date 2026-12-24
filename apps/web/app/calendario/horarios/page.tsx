import { listarPerfiles } from "@autoria/core";
import Link from "next/link";
import { db } from "@/lib/db";
import { nombreCanal } from "@/lib/formato";
import { sesion } from "@/lib/sesion";
import { guardarHorarios } from "./actions";

export const dynamic = "force-dynamic";

/** Lunes a domingo (dia: 0 = domingo). */
const DIAS = [
  { dia: 1, nombre: "Lunes" },
  { dia: 2, nombre: "Martes" },
  { dia: 3, nombre: "Miércoles" },
  { dia: 4, nombre: "Jueves" },
  { dia: 5, nombre: "Viernes" },
  { dia: 6, nombre: "Sábado" },
  { dia: 0, nombre: "Domingo" },
];

export default async function Horarios({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const q = await searchParams;
  const { tenantId } = await sesion();
  const perfiles = await listarPerfiles(db(), tenantId);

  return (
    <main className="ancho">
      <h1>Horarios de publicación</h1>
      <p className="meta">
        Elegí qué días y a qué hora publica cada red. Al aprobar un contenido te sugiero el próximo de estos horarios que esté
        libre (uno por día). Cambiarlos no mueve lo que ya está programado.
      </p>
      {q.ok && <p className="aviso ok">{q.ok}</p>}
      {q.error && <p className="aviso error">{q.error}</p>}

      <div className="horarios">
        {perfiles.map((p) => {
          const de = new Map(p.horarios.map((h) => [h.dia, h.hora]));
          return (
            <form key={p.id} action={guardarHorarios} className={`horarios-perfil ${p.canal}`}>
              <input type="hidden" name="profileId" value={p.id} />
              <h2>
                {nombreCanal(p.canal)} <small>· {p.nombre}</small>
              </h2>
              <p className="meta">Hora de {p.zonaHoraria.split("/").pop()?.replace(/_/g, " ")}</p>
              {DIAS.map((d) => (
                <div key={d.dia} className="horario-dia">
                  <label className="horario-check">
                    <input type="checkbox" name={`dia-${d.dia}`} defaultChecked={de.has(d.dia)} />
                    {d.nombre}
                  </label>
                  <input type="time" name={`hora-${d.dia}`} defaultValue={de.get(d.dia) ?? (p.canal === "linkedin" ? "09:00" : "19:00")} step={300} />
                </div>
              ))}
              <button className="primario">Guardar {nombreCanal(p.canal)}</button>
            </form>
          );
        })}
      </div>
      <p>
        <Link href="/calendario">Volver al calendario</Link>
      </p>
    </main>
  );
}
