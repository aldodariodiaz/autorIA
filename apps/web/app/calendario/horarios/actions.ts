"use server";

import { actualizarHorarios, ErrorDominio } from "@autoria/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { sesion } from "@/lib/sesion";

/** Guarda los días y horarios de publicación de un perfil (una fila por día activado). */
export async function guardarHorarios(form: FormData): Promise<void> {
  const { tenantId } = await sesion();
  const profileId = String(form.get("profileId") ?? "");
  const horarios = [0, 1, 2, 3, 4, 5, 6]
    .filter((dia) => form.get(`dia-${dia}`) === "on")
    .map((dia) => ({ dia, hora: String(form.get(`hora-${dia}`) ?? "").slice(0, 5) }));
  let aviso: string;
  try {
    await actualizarHorarios(db(), tenantId, profileId, horarios);
    aviso = "ok=" + encodeURIComponent("Horarios guardados. Se usan para sugerir la fecha al aprobar.");
  } catch (e) {
    aviso = "error=" + encodeURIComponent(e instanceof ErrorDominio ? e.message : "No pude guardar los horarios.");
  }
  revalidatePath("/calendario/horarios");
  redirect(`/calendario/horarios?${aviso}`);
}
