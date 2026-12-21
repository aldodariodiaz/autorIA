import { verificarFirmaMedia } from "@autoria/core";
import { contentVersions } from "@autoria/db";
import { renderImagen, renderPlaca } from "@autoria/media";
import { and, eq } from "drizzle-orm";
import { config } from "@/lib/config";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;
const noEncontrado = () => new Response("No encontrado", { status: 404 });

/**
 * JPEG público y temporal de una pieza de una versión, para que Instagram lo descargue al publicar.
 * Fuera de Cloudflare Access (bypass de /api/publico): la autorización es la firma HMAC con vencimiento
 * que arma el worker. Sin firma válida responde 404, sin dar pistas.
 */
export async function GET(req: Request, { params }: { params: Promise<{ tenantId: string; versionId: string; archivo: string }> }) {
  const { tenantId, versionId, archivo } = await params;
  const m = /^(imagen|\d{1,2})\.jpg$/.exec(archivo);
  const clave = config().AUTORIA_CLAVE_CIFRADO;
  if (!m || !clave || !UUID.test(tenantId) || !UUID.test(versionId)) return noEncontrado();
  const pieza = m[1]!;
  const q = new URL(req.url).searchParams;
  if (!verificarFirmaMedia({ tenantId, versionId, pieza }, Number(q.get("e")), q.get("s") ?? "", clave)) return noEncontrado();

  const [v] = await db()
    .select({ borrador: contentVersions.borrador })
    .from(contentVersions)
    .where(and(eq(contentVersions.tenantId, tenantId), eq(contentVersions.id, versionId)));
  if (!v) return noEncontrado();

  let jpg: Buffer | null = null;
  if (pieza === "imagen") {
    if (v.borrador.imagen?.titulo.trim()) jpg = await renderImagen(v.borrador.imagen, "jpeg");
  } else {
    const i = Number(pieza);
    const placa = v.borrador.placas[i];
    if (placa) jpg = await renderPlaca(placa, i, v.borrador.placas.length, "jpeg");
  }
  if (!jpg) return noEncontrado();
  return new Response(new Uint8Array(jpg), {
    headers: { "content-type": "image/jpeg", "content-length": String(jpg.length), "cache-control": "public, max-age=3600" },
  });
}
