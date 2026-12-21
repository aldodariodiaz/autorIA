import { listarContenidos } from "@autoria/core";
import { listarAportes } from "@autoria/db";
import Link from "next/link";
import { db } from "@/lib/db";
import { ETIQUETA_APORTE, ETIQUETA_ESTADO, fecha } from "@/lib/formato";
import { sesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";

export default async function Inicio() {
  const { tenantId } = await sesion();
  const aportes = await listarAportes(db(), tenantId, { limite: 20 });
  const contenidos = await listarContenidos(db(), tenantId, { aporteIds: aportes.map((a) => a.id) });
  const pendientes = contenidos.filter((c) => c.estado === "PENDING_APPROVAL" || c.estado === "CHANGES_REQUESTED");

  return (
    <main>
      <h1>
        Autor<span>IA</span>
      </h1>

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
                {c.canal === "linkedin" ? "LinkedIn" : "Instagram"} ·{" "}
                <span className={`estado ${c.estado}`}>{ETIQUETA_ESTADO[c.estado]}</span>
              </small>
            </li>
          ))}
        </ul>
      )}

      <h2>Aportes recientes</h2>
      {aportes.length === 0 ? (
        <p className="vacio">Todavía no hay aportes. Mandá uno con /autoria desde Claude Code.</p>
      ) : (
        <ul>
          {aportes.map((a) => (
            <li key={a.id}>
              <strong>{a.titulo}</strong>
              <br />
              <small>
                {a.fuente} · {ETIQUETA_APORTE[a.estado]} · {fecha.format(a.recibidoEn)}
                {a.ultimoError ? ` · ${a.ultimoError.slice(0, 120)}` : ""}
              </small>
              {contenidos
                .filter((c) => c.aporteId === a.id)
                .map((c) => (
                  <div key={c.id}>
                    <small>
                      →{" "}
                      <Link href={`/contenidos/${c.id}`}>
                        {c.canal === "linkedin" ? "LinkedIn" : "Instagram"}: {ETIQUETA_ESTADO[c.estado]}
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
