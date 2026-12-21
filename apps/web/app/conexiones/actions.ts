"use server";

import { cambiarPublicacionAutomatica, desconectarCuenta, ErrorDominio } from "@autoria/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { sesion } from "@/lib/sesion";

async function ejecutar(accion: () => Promise<unknown>, ok: string): Promise<never> {
  try {
    await accion();
  } catch (e) {
    if (e instanceof ErrorDominio) redirect(`/conexiones?${new URLSearchParams({ error: e.message })}`);
    throw e;
  }
  revalidatePath("/conexiones");
  redirect(`/conexiones?${new URLSearchParams({ ok })}`);
}

export async function automatica(form: FormData): Promise<void> {
  const { tenantId } = await sesion();
  const activa = form.get("activa") === "1";
  await ejecutar(
    () => cambiarPublicacionAutomatica(db(), tenantId, String(form.get("cuentaId")), activa),
    activa ? "Publicación automática activada." : "Publicación automática desactivada: te aviso para publicar a mano.",
  );
}

export async function desconectar(form: FormData): Promise<void> {
  const { tenantId } = await sesion();
  await ejecutar(() => desconectarCuenta(db(), tenantId, String(form.get("cuentaId"))), "Cuenta desconectada.");
}
