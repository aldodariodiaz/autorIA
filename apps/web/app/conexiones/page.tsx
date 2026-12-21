import { listarCuentas } from "@autoria/core";
import { editorialProfiles } from "@autoria/db";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/lib/db";
import { fechaEn, nombreCanal } from "@/lib/formato";
import { configLinkedIn } from "@/lib/linkedin";
import { sesion } from "@/lib/sesion";
import { automatica, desconectar } from "./actions";

export const dynamic = "force-dynamic";

export default async function Conexiones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const { tenantId } = await sesion();
  const perfiles = await db().select().from(editorialProfiles).where(eq(editorialProfiles.tenantId, tenantId));
  const cuentas = await listarCuentas(db(), tenantId);
  const linkedinListo = configLinkedIn() !== null;

  return (
    <main>
      <p>
        <Link href="/">← Inicio</Link>
      </p>
      <h1>Conexiones</h1>
      <p className="meta">
        Con una cuenta conectada y la publicación automática activada, AutorIA publica a la hora programada lo que
        aprobaste. Sin eso, te avisa por Telegram con el texto listo para publicar a mano.
      </p>
      {ok && <p className="aviso ok">{ok}</p>}
      {error && <p className="aviso error">{error}</p>}
      <ul>
        {perfiles.map((p) => {
          const c = cuentas.find((x) => x.profileId === p.id);
          const vencida = c && c.expiraEn.getTime() < Date.now();
          return (
            <li key={p.id}>
              <strong>{p.nombre}</strong> <small>· {nombreCanal(p.canal)}</small>
              {p.canal === "instagram" ? (
                <p className="meta">Publicación automática en Instagram: próximamente (hace falta generar las imágenes del carrusel).</p>
              ) : !linkedinListo ? (
                <p className="meta">Falta configurar la app de LinkedIn en el servidor (LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET, AUTORIA_CLAVE_CIFRADO).</p>
              ) : c ? (
                <>
                  <p className="meta">
                    Conectado como {c.nombre} ·{" "}
                    {vencida ? <span className="estado REJECTED">conexión vencida</span> : `vence el ${fechaEn(c.expiraEn, p.zonaHoraria)}`} ·{" "}
                    {c.publicacionAutomatica ? <span className="estado APPROVED">publica sola</span> : "publicación manual"}
                  </p>
                  <div className="acciones">
                    <form action={automatica}>
                      <input type="hidden" name="cuentaId" value={c.id} />
                      <input type="hidden" name="activa" value={c.publicacionAutomatica ? "0" : "1"} />
                      <button className={c.publicacionAutomatica ? undefined : "primario"}>
                        {c.publicacionAutomatica ? "Pasar a manual" : "Activar publicación automática"}
                      </button>
                    </form>
                    <a href={`/api/oauth/linkedin/inicio?perfil=${p.id}`}>Reconectar</a>
                    <form action={desconectar}>
                      <input type="hidden" name="cuentaId" value={c.id} />
                      <button>Desconectar</button>
                    </form>
                  </div>
                </>
              ) : (
                <p>
                  <a className="boton primario" href={`/api/oauth/linkedin/inicio?perfil=${p.id}`}>
                    Conectar LinkedIn
                  </a>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
