import { listarCuentas } from "@autoria/core";
import { editorialProfiles } from "@autoria/db";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/lib/db";
import { fechaEn, nombreCanal } from "@/lib/formato";
import { configInstagram } from "@/lib/instagram";
import { configLinkedIn } from "@/lib/linkedin";
import { sesion } from "@/lib/sesion";
import { automatica, desconectar } from "./actions";

export const dynamic = "force-dynamic";

export default async function Conexiones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const { tenantId } = await sesion();
  const perfiles = await db().select().from(editorialProfiles).where(eq(editorialProfiles.tenantId, tenantId));
  const cuentas = await listarCuentas(db(), tenantId);
  const listo = { linkedin: configLinkedIn() !== null, instagram: configInstagram() !== null };
  const faltan = {
    linkedin: "LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET, AUTORIA_CLAVE_CIFRADO",
    instagram: "META_APP_ID, META_APP_SECRET, META_INSTAGRAM_CONFIG_ID, AUTORIA_CLAVE_CIFRADO",
  };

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
              {!listo[p.canal] ? (
                <p className="meta">
                  Falta configurar la app de {nombreCanal(p.canal)} en el servidor ({faltan[p.canal]}).
                </p>
              ) : c ? (
                <>
                  <p className="meta">
                    Conectado como {c.nombre} ·{" "}
                    {vencida ? <span className="estado REJECTED">conexión vencida</span> : p.canal === "instagram" ? "no vence" : `vence el ${fechaEn(c.expiraEn, p.zonaHoraria)}`} ·{" "}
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
                    <a href={`/api/oauth/${p.canal}/inicio?perfil=${p.id}`}>Reconectar</a>
                    <form action={desconectar}>
                      <input type="hidden" name="cuentaId" value={c.id} />
                      <button>Desconectar</button>
                    </form>
                  </div>
                </>
              ) : (
                <p>
                  <a className="boton primario" href={`/api/oauth/${p.canal}/inicio?perfil=${p.id}`}>
                    Conectar {nombreCanal(p.canal)}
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
