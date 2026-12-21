import { fileURLToPath } from "node:url";
import { z } from "zod";
import { crearDb, type Db } from "./client.ts";
import { editorialProfiles, memberships, tenants, users } from "./schema.ts";

/** Siembra el tenant personal (v0) con sus dos perfiles editoriales. Idempotente. */
export async function sembrar(db: Db, ownerEmail: string): Promise<{ tenantId: string }> {
  return db.transaction(async (tx) => {
    const [tenant] = await tx
      .insert(tenants)
      .values({ slug: "personal", nombre: "Personal" })
      .onConflictDoUpdate({ target: tenants.slug, set: { slug: "personal" } })
      .returning();
    const [user] = await tx
      .insert(users)
      .values({ email: ownerEmail.toLowerCase() })
      .onConflictDoUpdate({ target: users.email, set: { email: ownerEmail.toLowerCase() } })
      .returning();
    if (!tenant || !user) throw new Error("No se pudo sembrar tenant/usuario");

    await tx.insert(memberships).values({ tenantId: tenant.id, userId: user.id, rol: "OWNER" }).onConflictDoNothing();
    await tx
      .insert(editorialProfiles)
      .values([
        {
          tenantId: tenant.id,
          nombre: "LinkedIn personal",
          canal: "linkedin",
          voz: "Profesional y analítica; primera persona solo cuando esté respaldada por resultados reales.",
          audiencia: "Profesionales de tecnología, arquitectos y líderes técnicos.",
          objetivos: ["Autoridad técnica"],
          restricciones: ["No revelar empleador, clientes ni emprendimientos propios."],
          postsPorSemana: 2,
        },
        {
          tenantId: tenant.id,
          nombre: "Instagram Didatic",
          canal: "instagram",
          voz: "Educativa, visual y accesible.",
          audiencia: "Personas interesadas en aprender tecnología e IA aplicada.",
          objetivos: ["Presencia de marca Didatic"],
          restricciones: ["No revelar casos de clientes sin permiso."],
          postsPorSemana: 3,
        },
      ])
      .onConflictDoNothing();
    return { tenantId: tenant.id };
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const email = z.email("Definí SEED_OWNER_EMAIL en .env").parse(process.env.SEED_OWNER_EMAIL);
  const { db, pool } = crearDb(process.env.DATABASE_URL);
  try {
    const { tenantId } = await sembrar(db, email);
    console.log(`Tenant personal listo: ${tenantId}`);
  } finally {
    await pool.end();
  }
}
