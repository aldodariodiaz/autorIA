import { listarAportes } from "@autoria/db";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { resolverTenantId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const fecha = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Argentina/Mendoza",
});

export default async function Inicio() {
  const tenantId = await resolverTenantId(db(), config().AUTORIA_TENANT_SLUG);
  const aportes = await listarAportes(db(), tenantId, { limite: 20 });
  return (
    <main>
      <h1>
        Autor<span>IA</span> · Aportes recientes
      </h1>
      {aportes.length === 0 ? (
        <p className="vacio">Todavía no hay aportes.</p>
      ) : (
        <ul>
          {aportes.map((a) => (
            <li key={a.id}>
              <strong>{a.titulo}</strong>
              <br />
              <small>
                {a.fuente} · {a.estado} · {fecha.format(a.recibidoEn)}
              </small>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
