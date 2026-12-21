// Crea un aporte de ejemplo con borradores FALSOS (sin llamar a la IA) para probar el panel.
import type { Redactor } from "@autoria/ai";
import { validarBrief } from "@autoria/contracts";
import { procesarAporte } from "@autoria/core";
import { crearDb, registrarAporte, tenants } from "@autoria/db";
import { eq } from "drizzle-orm";

const redactorDemo: Redactor = {
  async redactar({ formato }) {
    const carrusel = formato === "CAROUSEL";
    return {
      modelo: "demo",
      promptVersion: "demo@1",
      borrador: {
        cuerpo: carrusel
          ? "Los workflows no son el lugar para la lógica de negocio. Deslizá para ver por qué separar responsabilidades cambia todo. 👉"
          : "Durante un tiempo puse la lógica de negocio dentro de los workflows de automatización.\n\nFuncionaba, hasta que dejó de escalar: cada regla nueva implicaba tocar varios flujos.\n\nSepararlo en un backend con reglas propias y dejar al orquestador solo la coordinación simplificó el mantenimiento.\n\n¿Dónde ponés vos la lógica de negocio?",
        hashtags: carrusel ? ["automatizacion", "arquitectura", "n8n", "ia"] : ["arquitectura", "automatizacion", "n8n"],
        placas: carrusel
          ? [
              { titulo: "El problema", texto: "Reglas de negocio repartidas en muchos workflows." },
              { titulo: "Por qué pasa", texto: "Es rápido empezar así, pero cada cambio toca varios flujos." },
              { titulo: "La separación", texto: "Backend: reglas. Orquestador: coordina. Colas: desacoplan." },
              { titulo: "Lo aprendido", texto: "Cada pieza con una responsabilidad clara es más fácil de cambiar." },
              { titulo: "¿Y vos?", texto: "Contanos dónde vive tu lógica de negocio." },
            ]
          : [],
        media_brief: "Diagrama de tres capas: backend, orquestador y colas.",
        imagen: {
          tipo: "flujo",
          titulo: "Cada capa con una responsabilidad",
          subtitulo: "",
          carriles: [{ etiqueta: "", pasos: ["Backend", "Orquestador", "Colas"] }],
          columnas: [],
          destacado: "Backend",
        },
        alt_text: "Diagrama de arquitectura en tres capas",
        afirmaciones: [{ texto: "Separar responsabilidades simplifica el mantenimiento", tipo: "experiencia" }],
        incertidumbres: ["Confirmá si querés mencionar la herramienta de automatización por nombre."],
      },
    };
  },
};

const { db, pool } = crearDb(process.env.DATABASE_URL);
const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, process.env.AUTORIA_TENANT_SLUG ?? "personal"));
if (!tenant) throw new Error("No existe el tenant: corré pnpm db:seed");
const r = validarBrief({
  autoria: 1,
  fuente: "panel",
  titulo: `Demo: lógica de negocio fuera de los workflows (${new Date().toISOString().slice(11, 19)})`,
  que_hice: "Moví reglas de negocio desde workflows de automatización a un backend propio.",
  no_mencionar: ["ClienteDemo"],
});
if (!r.ok) throw new Error(r.problemas.join());
const { item } = await registrarAporte(db, tenant.id, r.brief);
console.log(JSON.stringify(await procesarAporte(db, redactorDemo, item)));
await pool.end();
