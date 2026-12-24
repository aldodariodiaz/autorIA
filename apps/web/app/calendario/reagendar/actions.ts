"use server";

import { aplicarReagenda } from "@autoria/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { sesion } from "@/lib/sesion";

const CambiosSchema = z.array(z.object({ publicationId: z.uuid(), desde: z.iso.datetime(), hasta: z.iso.datetime() })).max(200);

/** Aplica la propuesta que la persona confirmó: cada fecha nueva es una reaprobación. */
export async function aplicar(form: FormData): Promise<void> {
  const { tenantId, actor } = await sesion();
  let cambios;
  try {
    cambios = CambiosSchema.parse(JSON.parse(String(form.get("cambios") ?? "[]")));
  } catch {
    redirect("/calendario/reagendar?error=" + encodeURIComponent("La propuesta no es válida: generala de nuevo."));
  }
  const r = await aplicarReagenda(
    db(),
    tenantId,
    cambios.map((c) => ({ publicationId: c.publicationId, desde: new Date(c.desde), hasta: new Date(c.hasta) })),
    actor,
  );
  revalidatePath("/calendario");
  if (r.errores.length && !r.aplicadas) redirect("/calendario/reagendar?error=" + encodeURIComponent(r.errores[0]!));
  const aviso = `Reagendé ${r.aplicadas} publicación${r.aplicadas === 1 ? "" : "es"}${r.errores.length ? `; ${r.errores.length} no se pudieron mover` : ""}.`;
  redirect("/calendario?aviso=" + encodeURIComponent(aviso));
}
