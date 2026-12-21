import { validarBrief, type Borrador, type Brief } from "@autoria/contracts";
import { describe, expect, it } from "vitest";
import { detectarFugas, revisarBorrador } from "../src/revision.ts";

function borrador(parcial: Partial<Borrador> = {}): Borrador {
  return {
    cuerpo: "Separar la orquestación de la lógica de negocio simplifica el mantenimiento.",
    hashtags: ["arquitectura", "n8n"],
    placas: [],
    media_brief: "Diagrama de capas",
    alt_text: "Diagrama",
    afirmaciones: [{ texto: "Separar responsabilidades ayuda", tipo: "conceptual" }],
    incertidumbres: [],
    ...parcial,
  };
}

function brief(parcial: Record<string, unknown> = {}): Brief {
  const r = validarBrief({ autoria: 1, fuente: "claude-code", titulo: "T", que_hice: "X", ...parcial });
  if (!r.ok) throw new Error(r.problemas.join());
  return r.brief;
}

describe("detectarFugas", () => {
  it("detecta términos sin importar mayúsculas ni acentos", () => {
    const b = borrador({ cuerpo: "Trabajando con ACME y con Facturación Rápida aprendí..." });
    expect(detectarFugas(b, ["acme", "facturacion rapida"])).toEqual(["acme", "facturacion rapida"]);
  });

  it("no da falso positivo por subcadena dentro de otra palabra", () => {
    const b = borrador({ cuerpo: "Una asociación entre servicios" });
    expect(detectarFugas(b, ["Socia"])).toEqual([]);
  });

  it("detecta términos en hashtags compactados y en placas", () => {
    expect(detectarFugas(borrador({ hashtags: ["DidaticLabs"] }), ["Didatic Labs"])).toEqual(["Didatic Labs"]);
    expect(detectarFugas(borrador({ placas: [{ titulo: "Caso Socia", texto: "" }] }), ["Socia"])).toEqual(["Socia"]);
  });
});

describe("revisarBorrador", () => {
  const ctx = (b: Brief) => ({ brief: b, canal: "linkedin" as const, formato: "TEXT" as const });

  it("aprueba un borrador limpio y pasa incertidumbres como advertencias", () => {
    const r = revisarBorrador(borrador({ incertidumbres: ["¿cuántos workflows?"] }), ctx(brief()));
    expect(r.bloqueantes).toEqual([]);
    expect(r.advertencias).toHaveLength(1);
  });

  it("bloquea resultados sin resultados_reales y los permite si existen", () => {
    const b = borrador({ afirmaciones: [{ texto: "Reduje costos 40%", tipo: "resultado" }] });
    expect(revisarBorrador(b, ctx(brief())).bloqueantes[0]).toMatch(/resultados_reales/);
    expect(revisarBorrador(b, ctx(brief({ resultados_reales: "Bajó 40% el costo" }))).bloqueantes).toEqual([]);
  });

  it("bloquea fugas, límites de longitud y carruseles inválidos", () => {
    expect(revisarBorrador(borrador({ cuerpo: "Con ACME" }), ctx(brief({ no_mencionar: ["ACME"] }))).bloqueantes).toHaveLength(1);
    expect(revisarBorrador(borrador({ cuerpo: "x".repeat(3001) }), ctx(brief())).bloqueantes).toHaveLength(1);
    const ig = { brief: brief(), canal: "instagram" as const, formato: "CAROUSEL" as const };
    expect(revisarBorrador(borrador({ placas: [] }), ig).bloqueantes[0]).toMatch(/placas/);
  });
});
