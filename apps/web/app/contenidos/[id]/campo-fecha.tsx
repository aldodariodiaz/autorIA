"use client";

import { useState } from "react";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** "2026-12-30T09:00" → "martes 30/12 a las 09:00 · en 7 días" (hoy: "AAAA-MM-DD" en la zona del perfil). */
export function describirFecha(valor: string, hoy: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(valor);
  const h = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hoy);
  if (!m || !h) return null;
  const dia = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!);
  const diferencia = Math.round((dia - Date.UTC(+h[1]!, +h[2]! - 1, +h[3]!)) / 86_400_000);
  const relativo =
    diferencia === 0 ? "hoy" : diferencia === 1 ? "mañana" : diferencia === -1 ? "ayer" : diferencia > 0 ? `en ${diferencia} días` : `hace ${-diferencia} días`;
  return `${DIAS[new Date(dia).getUTCDay()]} ${m[3]}/${m[2]} a las ${m[4]} · ${relativo}`;
}

export function CampoFecha({ etiqueta, valorInicial, hoy }: { etiqueta: string; valorInicial: string; hoy: string }) {
  const [valor, setValor] = useState(valorInicial);
  const texto = describirFecha(valor, hoy);
  return (
    <label className="fecha">
      {etiqueta}
      <input type="datetime-local" name="programada" required value={valor} onChange={(e) => setValor(e.target.value)} />
      {texto && <span className="fecha-dia">{texto}</span>}
    </label>
  );
}
