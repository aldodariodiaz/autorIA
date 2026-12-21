import { validarBrief } from "@autoria/contracts";
import { describe, expect, it } from "vitest";
import { mensajeRedactor } from "../src/prompts.ts";
import type { PerfilRedaccion } from "../src/redactor.ts";

const r = validarBrief({ autoria: 1, fuente: "telegram", titulo: "Túneles", que_hice: "Expuse servicios sin abrir puertos." });
if (!r.ok) throw new Error("brief inválido");
const perfil: PerfilRedaccion = { nombre: "IG", canal: "instagram", voz: "v", audiencia: "a", objetivos: [], restricciones: [] };

describe("mensajeRedactor", () => {
  it("incluye la identidad visual del perfil solo si está definida", () => {
    expect(mensajeRedactor({ brief: r.brief, perfil, formato: "CAROUSEL" })).not.toContain("<identidad_visual>");
    const m = mensajeRedactor({
      brief: r.brief,
      perfil: { ...perfil, brandKit: { identidadVisual: "Paleta: Pino #0F3D36 <x>" } },
      formato: "CAROUSEL",
    });
    expect(m).toContain("<identidad_visual>");
    expect(m).toContain("Pino #0F3D36 ‹x›");
  });
});
