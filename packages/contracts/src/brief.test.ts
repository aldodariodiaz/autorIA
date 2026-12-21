import { describe, expect, it } from "vitest";
import { type Brief, type BriefResult, hashBrief, pareceBrief, parsearBriefTexto, validarBrief } from "./brief.ts";

function parearBriefOk(r: BriefResult): Brief {
  if (!r.ok) throw new Error(r.problemas.join("\n"));
  return r.brief;
}

const minimo = {
  autoria: 1,
  fuente: "claude-code",
  titulo: "Centralizar configuración de modelos LLM",
  que_hice: "Moví la selección de modelo a una tabla central.",
};

describe("validarBrief", () => {
  it("acepta un brief mínimo y aplica defaults", () => {
    const r = parearBriefOk(validarBrief(minimo));
    expect(r.canales).toEqual(["linkedin", "instagram"]);
    expect(r.no_mencionar).toEqual([]);
    expect(r.resultados_reales).toBeUndefined();
  });

  it("informa campos faltantes en español", () => {
    const r = validarBrief({ autoria: 1, fuente: "telegram" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.problemas).toContain("Falta el campo «titulo».");
      expect(r.problemas).toContain("Falta el campo «que_hice».");
    }
  });

  it("rechaza versión de contrato desconocida y campos extra", () => {
    expect(validarBrief({ ...minimo, autoria: 2 }).ok).toBe(false);
    const r = validarBrief({ ...minimo, cliente: "ACME" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problemas.join(" ")).toContain("cliente");
  });

  it("rechaza canales vacíos o inválidos", () => {
    expect(validarBrief({ ...minimo, canales: [] }).ok).toBe(false);
    expect(validarBrief({ ...minimo, canales: ["tiktok"] }).ok).toBe(false);
  });
});

describe("parsearBriefTexto (Telegram)", () => {
  const yaml = `autoria: 1
titulo: n8n como orquestador
que_hice: Saqué la lógica de negocio de los workflows.
no_mencionar:
  - Socia
canales: [linkedin]`;

  it("detecta la marca de brief", () => {
    expect(pareceBrief(yaml)).toBe(true);
    expect(pareceBrief("se me ocurrió una idea sobre n8n")).toBe(false);
  });

  it("parsea YAML suelto usando la fuente por defecto", () => {
    const b = parearBriefOk(parsearBriefTexto(yaml, "telegram"));
    expect(b.fuente).toBe("telegram");
    expect(b.no_mencionar).toEqual(["Socia"]);
    expect(b.canales).toEqual(["linkedin"]);
  });

  it("parsea un bloque ``` con texto alrededor y respeta la fuente declarada", () => {
    const msg = "Acá va:\n```yaml\n" + yaml + "\nfuente: chatgpt\n```\ngracias";
    expect(parearBriefOk(parsearBriefTexto(msg, "telegram")).fuente).toBe("chatgpt");
  });

  it("reporta YAML inválido sin lanzar", () => {
    const r = parsearBriefTexto("autoria: 1\ntitulo: [sin cerrar", "telegram");
    expect(r.ok).toBe(false);
  });
});

describe("hashBrief", () => {
  it("no depende del orden de los campos", () => {
    const a = parearBriefOk(validarBrief(minimo));
    const b = parearBriefOk(validarBrief(Object.fromEntries(Object.entries(minimo).reverse())));
    expect(hashBrief(a)).toBe(hashBrief(b));
  });

  it("cambia si cambia el contenido", () => {
    const a = parearBriefOk(validarBrief(minimo));
    const b = parearBriefOk(validarBrief({ ...minimo, titulo: "Otro" }));
    expect(hashBrief(a)).not.toBe(hashBrief(b));
  });
});
