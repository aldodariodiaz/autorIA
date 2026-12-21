import { fileURLToPath } from "node:url";
import { z } from "zod";
import { crearDb, type Db } from "./client.ts";
import { editorialProfiles, memberships, tenants, users } from "./schema.ts";

/** Identidad visual de Didatic (fuente: brand/DESIGN.md de Didatic). */
export const IDENTIDAD_VISUAL_DIDATIC = `Sobrio, técnico y cálido: "ingeniería seria", no hype. Mucho aire, jerarquía clara, pocas cosas por placa.
Paleta: Pino #0F3D36 (marca, títulos, fondos oscuros), Grafito #1B1D22 (texto, fondos oscuros), Hueso #F3F0EA (fondo claro principal), Niebla #DAD7D0 (bordes, divisores), Pino claro #2F7A6E (acentos sobre fondo oscuro), Piedra #8C8A84 (solo texto grande o decorativo), Señal #FF5B24 (acento escaso, máximo 10 % de la placa; texto encima siempre Grafito, nunca blanco).
Fondos alternados: Hueso con texto Grafito/Pino, o Pino/Grafito con texto Hueso.
Tipografía: Hanken Grotesk (títulos en 600, nunca más pesado); JetBrains Mono para datos, etiquetas y términos técnicos.
Prohibido: degradados, neón, glassmorphism, emojis como íconos, íconos de cerebros, robots, chips o circuitos.
Íconos de trazo lineal 1.5–2 px y esquinas rectas. Diagramas con líneas rectas a 90°, nodos rectangulares, conectores Niebla/Pino y el nodo destacado en Señal. Marcador propio: cuadrado pequeño en Señal como viñeta.`;

/** Huecos por defecto (hora de Mendoza): LinkedIn mar/jue 9:00; Instagram lun/mié/vie 19:00. */
export const HORARIOS_LINKEDIN = [
  { dia: 2, hora: "09:00" },
  { dia: 4, hora: "09:00" },
];
export const HORARIOS_INSTAGRAM = [
  { dia: 1, hora: "19:00" },
  { dia: 3, hora: "19:00" },
  { dia: 5, hora: "19:00" },
];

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
          horarios: HORARIOS_LINKEDIN,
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
          horarios: HORARIOS_INSTAGRAM,
          brandKit: { identidadVisual: IDENTIDAD_VISUAL_DIDATIC },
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
