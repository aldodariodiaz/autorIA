import { versionParaDibujar } from "@autoria/db";
import { renderImagen, renderPlaca } from "@autoria/media";
import { db } from "@/lib/db";
import { sesion } from "@/lib/sesion";

export const dynamic = "force-dynamic";

/**
 * PNG de una versión: "imagen" (representativa) o el índice de una placa del carrusel.
 * Se dibuja desde la especificación guardada en la versión (inmutable). Protegida por Access.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ versionId: string; pieza: string }> }) {
  const { versionId, pieza } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(versionId)) return new Response("No encontrado", { status: 404 });
  const { tenantId } = await sesion();
  const v = await versionParaDibujar(db(), tenantId, versionId);
  if (!v) return new Response("No encontrado", { status: 404 });

  let png: Buffer | null = null;
  if (pieza === "imagen" && v.borrador.imagen?.titulo.trim()) png = await renderImagen(v.borrador.imagen, "png", { categoria: v.categoria });
  else if (/^\d+$/.test(pieza)) {
    const i = Number(pieza);
    const placa = v.borrador.placas[i];
    if (placa) png = await renderPlaca(placa, i, v.borrador.placas.length, "png", { categoria: v.categoria });
  }
  if (!png) return new Response("No encontrado", { status: 404 });
  return new Response(new Uint8Array(png), {
    headers: { "content-type": "image/png", "cache-control": "private, max-age=86400" },
  });
}
