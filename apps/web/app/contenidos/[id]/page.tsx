import { CATEGORIAS, ETIQUETA_CATEGORIA, TIPOS_IMAGEN, type Borrador } from "@autoria/contracts";
import { ACTIVAS, aLocal, cuentaDelPerfil, obtenerContenido, puedePublicarSola, sugerirHueco, ultimaCategoriaPublicada } from "@autoria/core";
import { VERSION_RENDER } from "@autoria/media";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { diaEn, ETIQUETA_ESTADO, ETIQUETA_PUBLICACION, fecha, fechaEn, nombreCanal } from "@/lib/formato";
import { sesion } from "@/lib/sesion";
import { carrilesATexto, columnasATexto } from "@/lib/imagen";
import { CampoFecha } from "./campo-fecha";
import { aprobar, categoria, desprogramar, editar, proponerImagen, publicada, rechazar, reintentar } from "./actions";

/** Campos ocultos que atan la decisión a la versión exacta que se está viendo. */
function Version({ contentId, versionId, hash }: { contentId: string; versionId: string; hash: string }) {
  return (
    <>
      <input type="hidden" name="contentId" value={contentId} />
      <input type="hidden" name="versionId" value={versionId} />
      <input type="hidden" name="hash" value={hash} />
    </>
  );
}

export const dynamic = "force-dynamic";

function PreviewLinkedIn({ b, versionId, diseno }: { b: Borrador; versionId: string; diseno: string }) {
  return (
    <div className="preview linkedin">
      <p className="cuerpo">{b.cuerpo}</p>
      {b.hashtags.length > 0 && <p className="hashtags">{b.hashtags.map((h) => `#${h}`).join(" ")}</p>}
      {b.imagen?.titulo.trim() && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="imagen" src={`/api/media/${versionId}/imagen?d=${diseno}`} alt={b.alt_text || b.imagen.titulo} />
      )}
    </div>
  );
}

function PreviewInstagram({ b, versionId, diseno }: { b: Borrador; versionId: string; diseno: string }) {
  return (
    <div className="preview instagram">
      <div className="placas">
        {b.placas.map((p, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="placa-img" key={i} src={`/api/media/${versionId}/${i}?d=${diseno}`} alt={`${i + 1}/${b.placas.length}: ${p.titulo}`} />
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
  const zona = d.perfil.zonaHoraria;
  // Va en la URL de las imágenes: si cambia el diseño o la categoría, el navegador no usa la copia vieja.
  const diseno = encodeURIComponent(`${VERSION_RENDER}-${d.aporte.categoria ?? "sin"}`);
  const pub = d.publicacion;
  const activa = pub && (ACTIVAS as readonly string[]).includes(pub.estado) ? pub : null;
  const automatica = puedePublicarSola(await cuentaDelPerfil(db(), tenantId, d.perfil.id));
  const programable = decidible || (d.content.estado === "APPROVED" && d.aprobacionVigente !== null);
  const hueco = programable ? await sugerirHueco(db(), tenantId, d.content.id) : null;
  const ultimaCategoria = programable ? await ultimaCategoriaPublicada(db(), tenantId, d.perfil.id) : null;
  const repiteCategoria = Boolean(d.aporte.categoria && ultimaCategoria === d.aporte.categoria && !activa);
  const campoFecha = (
    <CampoFecha
      etiqueta={`Publicar el (${zona.split("/").pop()?.replace(/_/g, " ")})`}
      valorInicial={aLocal(activa?.programadaPara ?? hueco ?? new Date(Date.now() + 3_600_000), zona)}
      hoy={diaEn(new Date(), zona)}
    />
  );

  return (
    <main>
      <h1>{d.aporte.titulo}</h1>
      <p className="meta">
        <span className={`estado ${d.content.estado}`}>{ETIQUETA_ESTADO[d.content.estado]}</span> ·{" "}
        {nombreCanal(d.content.canal)} ({d.perfil.nombre}) · {d.content.formato} · versión {v.numero} (
        {v.autor === "IA" ? `IA, ${v.modelo}` : "editada"}) · hash <code>{v.hash.slice(0, 10)}</code>
      </p>
      <form action={categoria} className="categoria">
        <input type="hidden" name="contentId" value={d.content.id} />
        <input type="hidden" name="aporteId" value={d.aporte.id} />
        <label>
          Categoría
          <select name="categoria" defaultValue={d.aporte.categoria ?? ""}>
            <option value="">Sin categoría</option>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {ETIQUETA_CATEGORIA[c]}
              </option>
            ))}
          </select>
        </label>
        <button>Guardar</button>
      </form>
      {ok && <p className="aviso ok">{ok}</p>}
      {error && <p className="aviso error">{error}</p>}
      {d.aprobacionVigente && (
        <p className="aviso ok">
          Aprobada por {d.aprobacionVigente.actor} el {fecha.format(d.aprobacionVigente.createdAt)}
          {d.aprobacionVigente.programadaPara ? ` para publicar el ${fechaEn(d.aprobacionVigente.programadaPara, zona)}` : ""}
          . Solo esta versión está autorizada.
        </p>
      )}

      {pub && pub.estado === "PUBLISHED" && (
        <p className="aviso ok">
          Publicada el {fechaEn(pub.publicadaEn!, zona)}
          {pub.url ? (
            <>
              {" "}
              · <a href={pub.url}>ver publicación</a>
            </>
          ) : null}
          .
        </p>
      )}

      {activa && (
        <section className="publicacion">
          <h2>
            <span className={`estado ${activa.estado}`}>{ETIQUETA_PUBLICACION[activa.estado]}</span>:{" "}
            {fechaEn(activa.programadaPara, zona)}
          </h2>
          {activa.estado === "SCHEDULED" && (
            <p className="meta">
              {automatica
                ? `AutorIA la publica sola en ${nombreCanal(d.content.canal)} a esa hora.`
                : "A esa hora te aviso por Telegram con el texto para publicarla a mano."}
            </p>
          )}
          {activa.estado === "UNKNOWN" && (
            <>
              <p className="aviso error">
                No se pudo confirmar si se publicó{activa.motivo ? ` (${activa.motivo})` : ""}. Fijate en {nombreCanal(d.content.canal)}: si
                salió, marcala como publicada (pegá el link); si no salió, reintentá.
              </p>
              <form action={reintentar}>
                <input type="hidden" name="contentId" value={d.content.id} />
                <input type="hidden" name="publicacionId" value={activa.id} />
                <button>No salió: reintentar</button>
              </form>
            </>
          )}
          {activa.estado === "REMINDED" && activa.motivo && <p className="nota">{activa.motivo}</p>}
          {activa.estado !== "PUBLISHING" && (
          <form action={publicada} className="en-linea">
            <input type="hidden" name="contentId" value={d.content.id} />
            <input type="hidden" name="publicacionId" value={activa.id} />
            <input name="url" placeholder="Enlace a la publicación (opcional)" />
            <button className="primario">{activa.estado === "UNKNOWN" ? "Sí salió" : "Ya la publiqué"}</button>
          </form>
          )}
          <details>
            <summary>Reprogramar o quitar del calendario</summary>
            <form action={aprobar} className="en-linea">
              <Version contentId={d.content.id} versionId={v.id} hash={v.hash} />
              {campoFecha}
              <button>Reprogramar (reaprueba esta versión)</button>
            </form>
            <form action={desprogramar}>
              <input type="hidden" name="contentId" value={d.content.id} />
              <input type="hidden" name="publicacionId" value={activa.id} />
              <button>Quitar del calendario</button>
            </form>
          </details>
        </section>
      )}

      {!activa && d.content.estado === "APPROVED" && d.aprobacionVigente && (
        <section className="publicacion">
          <h2>Aprobada sin fecha</h2>
          <form action={aprobar} className="en-linea">
            <Version contentId={d.content.id} versionId={v.id} hash={v.hash} />
            {campoFecha}
            <button className="primario">Programar</button>
          </form>
        </section>
      )}

      {d.content.canal === "linkedin" ? <PreviewLinkedIn b={b} versionId={v.id} diseno={diseno} /> : <PreviewInstagram b={b} versionId={v.id} diseno={diseno} />}
      {d.content.canal === "linkedin" && d.content.estado !== "PUBLISHED" && (
        <form action={proponerImagen} className="en-linea">
          <input type="hidden" name="contentId" value={d.content.id} />
          <input type="hidden" name="baseVersionId" value={v.id} />
          <button>
            {b.imagen?.titulo.trim() ? "Regenerar imagen con IA" : "Proponer imagen con IA"} (crea la versión {v.numero + 1})
          </button>
        </form>
      )}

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
          <form action={aprobar} className="en-linea">
            <Version contentId={d.content.id} versionId={v.id} hash={v.hash} />
            {campoFecha}
            <button className="primario">Aprobar versión {v.numero} y programar</button>
          </form>
          {repiteCategoria && (
            <p className="nota">
              La publicación anterior de este perfil también es de {ETIQUETA_CATEGORIA[d.aporte.categoria!]}: quizás
              convenga otra fecha o intercalar otro tema.
            </p>
          )}
          <form action={rechazar} className="rechazo">
            <Version contentId={d.content.id} versionId={v.id} hash={v.hash} />
            <input name="nota" placeholder="Motivo (opcional)" />
            <button>Rechazar</button>
          </form>
        </section>
      )}

      {d.content.estado !== "PUBLISHED" && (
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
          {d.content.canal === "linkedin" && (
            <fieldset>
              <legend>Imagen</legend>
              <label>
                Tipo
                <select name="imagen_tipo" defaultValue={b.imagen?.tipo ?? ""}>
                  <option value="">Sin imagen</option>
                  {TIPOS_IMAGEN.map((t) => (
                    <option key={t} value={t}>
                      {t === "frase" ? "Frase" : t === "flujo" ? "Flujo (pasos)" : "Comparación (2 columnas)"}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Título
                <input name="imagen_titulo" defaultValue={b.imagen?.titulo ?? ""} />
              </label>
              <label>
                Bajada (opcional)
                <input name="imagen_subtitulo" defaultValue={b.imagen?.subtitulo ?? ""} />
              </label>
              <label>
                Flujo: un carril por línea, «Etiqueta: paso / paso / paso»
                <textarea name="imagen_carriles" rows={3} defaultValue={carrilesATexto(b.imagen)} />
              </label>
              <label>
                Comparación: una columna por línea, «Título: ítem; ítem»
                <textarea name="imagen_columnas" rows={2} defaultValue={columnasATexto(b.imagen)} />
              </label>
              <label>
                Destacado (texto exacto de un paso o ítem)
                <input name="imagen_destacado" defaultValue={b.imagen?.destacado ?? ""} />
              </label>
              <label>
                Texto alternativo
                <input name="alt_text" defaultValue={b.alt_text} />
              </label>
            </fieldset>
          )}
          <button>Guardar como nueva versión</button>
        </form>
      </details>
      )}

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
              {x.programadaPara ? ` · para el ${fechaEn(x.programadaPara, zona)}` : ""}
              {x.nota ? ` · «${x.nota}»` : ""}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
