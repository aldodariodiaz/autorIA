import { decodeJwt } from "jose";
import { headers } from "next/headers";
import Link from "next/link";
import { CABECERA_JWT_ACCESS } from "@/lib/access";
import { config } from "@/lib/config";
import { emailDelPedido } from "@/lib/sesion";

export const dynamic = "force-dynamic";

/** Diagnóstico de Cloudflare Access: muestra audiencia y emisor del token del pedido (nunca el token). */
export default async function Acceso() {
  const token = (await headers()).get(CABECERA_JWT_ACCESS);
  let datos: { aud: string[]; iss: string } | null = null;
  try {
    if (token) {
      const p = decodeJwt(token);
      datos = { aud: [p.aud ?? []].flat(), iss: String(p.iss ?? "") };
    }
  } catch {
    datos = null;
  }
  const { CF_ACCESS_TEAM_DOMAIN, CF_ACCESS_AUD } = config();
  const verificando = Boolean(CF_ACCESS_TEAM_DOMAIN && CF_ACCESS_AUD);
  const email = await emailDelPedido();

  return (
    <main>
      <p>
        <Link href="/">← Inicio</Link>
      </p>
      <h1>Cloudflare Access</h1>
      {!datos ? (
        <p className="vacio">Este pedido no trae token de Access (¿entraste sin pasar por Cloudflare?).</p>
      ) : (
        <div className="preview">
          <p>
            <strong>Emisor:</strong> <code>{datos.iss}</code>
          </p>
          <p>
            <strong>AUD:</strong>
          </p>
          {datos.aud.map((a) => (
            <p key={a}>
              <code>{a}</code>
            </p>
          ))}
        </div>
      )}
      <p className="meta">
        {verificando
          ? email
            ? `Firma verificada: identificado como ${email}.`
            : "La verificación está activa pero este token no la pasó."
          : "La verificación de firma todavía no está activa (faltan CF_ACCESS_TEAM_DOMAIN y CF_ACCESS_AUD)."}
      </p>
    </main>
  );
}
