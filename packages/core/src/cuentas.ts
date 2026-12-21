import { socialAccounts, type Db, type SocialAccount } from "@autoria/db";
import { and, eq, gt, isNull, lt, or } from "drizzle-orm";
import { ErrorDominio } from "./aprobacion.ts";
import { cifrar, descifrar } from "./cifrado.ts";

export const DIAS_AVISO_VENCIMIENTO = 7;

/** Conecta (o reconecta) la cuenta de un perfil. Reconectar conserva la preferencia de publicación automática. */
export async function guardarCuenta(
  db: Db,
  tenantId: string,
  entrada: {
    profileId: string;
    canal: SocialAccount["canal"];
    autor: string;
    nombre: string;
    accessToken: string;
    expiraEn: Date;
    scopes: string;
  },
  clave: string,
): Promise<SocialAccount> {
  const valores = {
    tenantId,
    profileId: entrada.profileId,
    canal: entrada.canal,
    autor: entrada.autor,
    nombre: entrada.nombre,
    tokenCifrado: cifrar(entrada.accessToken, clave),
    expiraEn: entrada.expiraEn,
    scopes: entrada.scopes,
    avisoVencimientoEn: null,
  };
  const [c] = await db
    .insert(socialAccounts)
    .values(valores)
    .onConflictDoUpdate({ target: [socialAccounts.tenantId, socialAccounts.profileId], set: valores })
    .returning();
  return c!;
}

export async function listarCuentas(db: Db, tenantId: string): Promise<SocialAccount[]> {
  return db.select().from(socialAccounts).where(eq(socialAccounts.tenantId, tenantId));
}

export async function cuentaDelPerfil(db: Db, tenantId: string, profileId: string): Promise<SocialAccount | null> {
  const [c] = await db
    .select()
    .from(socialAccounts)
    .where(and(eq(socialAccounts.tenantId, tenantId), eq(socialAccounts.profileId, profileId)));
  return c ?? null;
}

/** La cuenta puede publicar sola: automática activada y token vigente. */
export const puedePublicarSola = (c: SocialAccount | null, ahora = new Date()): c is SocialAccount =>
  Boolean(c && c.publicacionAutomatica && c.expiraEn.getTime() > ahora.getTime());

export const tokenDe = (c: SocialAccount, clave: string) => descifrar(c.tokenCifrado, clave);

export async function cambiarPublicacionAutomatica(
  db: Db,
  tenantId: string,
  cuentaId: string,
  activa: boolean,
): Promise<void> {
  const r = await db
    .update(socialAccounts)
    .set({ publicacionAutomatica: activa })
    .where(and(eq(socialAccounts.tenantId, tenantId), eq(socialAccounts.id, cuentaId)))
    .returning({ id: socialAccounts.id });
  if (!r.length) throw new ErrorDominio("NO_ENCONTRADO", "Cuenta inexistente");
}

export async function desconectarCuenta(db: Db, tenantId: string, cuentaId: string): Promise<void> {
  await db.delete(socialAccounts).where(and(eq(socialAccounts.tenantId, tenantId), eq(socialAccounts.id, cuentaId)));
}

/** Cuentas cuyo token vence pronto y no se avisó en los últimos 3 días. Marca el aviso. */
export async function tomarCuentasPorVencer(db: Db, ahora = new Date()): Promise<SocialAccount[]> {
  const limite = new Date(ahora.getTime() + DIAS_AVISO_VENCIMIENTO * 86_400_000);
  const hace3Dias = new Date(ahora.getTime() - 3 * 86_400_000);
  return db
    .update(socialAccounts)
    .set({ avisoVencimientoEn: ahora })
    .where(
      and(
        lt(socialAccounts.expiraEn, limite),
        or(isNull(socialAccounts.avisoVencimientoEn), lt(socialAccounts.avisoVencimientoEn, hace3Dias)),
      ),
    )
    .returning();
}

/** Cuentas de un canal con token vigente que vence antes de `limite` (para renovarlo). */
export async function cuentasARenovar(db: Db, canal: SocialAccount["canal"], limite: Date, ahora = new Date()): Promise<SocialAccount[]> {
  return db
    .select()
    .from(socialAccounts)
    .where(and(eq(socialAccounts.canal, canal), lt(socialAccounts.expiraEn, limite), gt(socialAccounts.expiraEn, ahora)));
}

/** Reemplaza el token de una cuenta (renovación) y limpia el aviso de vencimiento. */
export async function actualizarToken(
  db: Db,
  cuenta: Pick<SocialAccount, "id" | "tenantId">,
  token: { accessToken: string; expiraEn: Date },
  clave: string,
): Promise<void> {
  await db
    .update(socialAccounts)
    .set({ tokenCifrado: cifrar(token.accessToken, clave), expiraEn: token.expiraEn, avisoVencimientoEn: null })
    .where(and(eq(socialAccounts.tenantId, cuenta.tenantId), eq(socialAccounts.id, cuenta.id)));
}
