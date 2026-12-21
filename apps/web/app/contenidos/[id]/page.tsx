import type { Borrador } from "@autoria/contracts";
import { obtenerContenido } from "@autoria/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fecha, ETIQUETA_ESTADO } from "@/lib/formato";
import { sesion } from "@/lib/sesion";
import { aprobar, editar, rechazar } from "./actions";

export const dynamic = "force-dynamic";

function PreviewLinkedIn({ b }: { b: Borrador }) {
  return (
    <div className="preview linkedin">
      <p className="cuerpo">{b.cuerpo}</p>
      {b.hashtags.length > 0 && <p className="hashtags">{b.hashtags.map((h) => `#${h}`).join(" ")}</p>}
    </div>
  );
}

function PreviewInstagram({ b }: { b: Borrador }) {
  return (
    <div className="preview instagram">
      <div className="placas">
        {b.placas.map((p, i) => (
          <div className="placa" key={i}>
            <span className="num">
              {i + 1}/{b.placas.length}
            </span>
            <strong>{p.titulo}</strong>
            <p>{p.texto}</p>
          </div>
        ))}
      </div>
      <p className="cuerpo">{b.cuerpo}</p>
      {b.hashtags.length > 0 && <p className="hashtags">{b.hashtags.map((h) => `#${h}`).join(" ")}</p>}
    </div>
  );
}

export default async function Contenido({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { tenantId } = await sesion();
  const d = await obtenerContenido(db(), tenantId, id);
  if (!d) notFound();

  const v = d.versiones[0]!;
  const b = v.borrador;
  const decidible = d.content.estado === "PENDING_APPROVAL" && v.revision.bloqueantes.length === 0;

  return (
    <main>
      <p>
        <Link href="/">← Inicio</Link>
      </p>
      <h1>{d.aporte.titulo}</h1>
      <p className="meta">
        <span className={`estado ${d.content.estado}`}>{ETIQUETA_ESTADO[d.content.estado]}</span> ·{" "}
        {d.content.canal === "linkedin" ? "LinkedIn" : "Instagram"} · {d.content.formato} · versión {v.numero} (
        {v.autor === "IA" ? `IA, ${v.modelo}` : "editada"}) · hash <code>{v.hash.slice(0, 10)}</code>
      </p>
      {ok && <p className="aviso ok">{ok}</p>}
      {error && <p className="aviso error">{error}</p>}
      {d.aprobacionVigente && (
        <p className="aviso ok">
          Aprobada por {d.aprobacionVigente.actor} el {fecha.format(d.aprobacionVigente.createdAt)}. Solo esta versión
          está autorizada.
        </p>
      )}

      {d.content.canal === "linkedin" ? <PreviewLinkedIn b={b} /> : <PreviewInstagram b={b} />}

      {(v.revision.bloqueantes.length > 0 || v.revision.advertencias.length > 0) && (
        <section className="revision">
          <h2>Revisión automática</h2>
          <ul>
            {v.revision.bloqueantes.map((x, i) => (
              <li className="bloqueante" key={`b${i}`}>
                {x}
              </li>
            ))}
            {v.revision.advertencias.map((x, i) => (
              <li className="advertencia" key={`a${i}`}>
                {x}
              </li>
            ))}
          </ul>
        </section>
      )}

      {b.media_brief && (
        <p className="meta">
          <strong>Imagen sugerida:</strong> {b.media_brief}
        </p>
      )}

      {decidible && (
        <section className="acciones">
          <form action={aprobar}>
            <input type="hidden" name="contentId" value={d.content.id} />
            <input type="hidden" name="versionId" value={v.id} />
            <input type="hidden" name="hash" value={v.hash} />
            <button className="primario">Aprobar versión {v.numero}</button>
          </form>
          <form action={rechazar} className="rechazo">
            <input type="hidden" name="contentId" value={d.content.id} />
            <input type="hidden" name="versionId" value={v.id} />
            <input type="hidden" name="hash" value={v.hash} />
            <input name="nota" placeholder="Motivo (opcional)" />
            <button>Rechazar</button>
          </form>
        </section>
      )}

      <details className="editor" open={d.content.estado === "CHANGES_REQUESTED"}>
        <summary>Editar (crea la versión {v.numero + 1})</summary>
        <form action={editar}>
          <input type="hidden" name="contentId" value={d.content.id} />
          <input type="hidden" name="baseVersionId" value={v.id} />
          {b.placas.map((p, i) => (
            <fieldset key={i}>
              <legend>Placa {i + 1}</legend>
              <input name={`placa_titulo_${i}`} defaultValue={p.titulo} />
              <textarea name={`placa_texto_${i}`} defaultValue={p.texto} rows={3} />
            </fieldset>
          ))}
          <label>
            {d.content.canal === "linkedin" ? "Texto del post" : "Caption"}
            <textarea name="cuerpo" defaultValue={b.cuerpo} rows={14} />
          </label>
          <label>
            Hashtags (separados por espacio)
            <input name="hashtags" defaultValue={b.hashtags.join(" ")} />
          </label>
          <button>Guardar como nueva versión</button>
        </form>
      </details>

      <section>
        <h2>Historial</h2>
        <ul className="historial">
          {d.versiones.map((x) => (
            <li key={x.id}>
              v{x.numero} · {x.autor === "IA" ? "IA" : "humano"} · {fecha.format(x.createdAt)} ·{" "}
              <code>{x.hash.slice(0, 10)}</code>
            </li>
          ))}
          {d.decisiones.map((x) => (
            <li key={x.id}>
              {x.decision === "APPROVED" ? "Aprobó" : "Rechazó"} {x.actor} ·{" "}
              v{d.versiones.find((y) => y.id === x.versionId)?.numero} · {fecha.format(x.createdAt)}
              {x.nota ? ` · «${x.nota}»` : ""}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
