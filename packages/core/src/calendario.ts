import type { Horario } from "@autoria/db";

// Funciones puras de fechas en la zona horaria de un perfil (sin dependencias).

function partes(d: Date, zona: string) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
  }).formatToParts(d);
  const v = (t: string) => f.find((p) => p.type === t)!.value;
  const dias = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    anio: Number(v("year")),
    mes: Number(v("month")),
    dia: Number(v("day")),
    hora: Number(v("hour")),
    minuto: Number(v("minute")),
    segundo: Number(v("second")),
    diaSemana: dias.indexOf(v("weekday")),
  };
}

/** Desfase (ms) de la zona respecto de UTC en un instante. */
function desfase(instante: number, zona: string): number {
  const p = partes(new Date(instante), zona);
  return Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo) - Math.floor(instante / 1000) * 1000;
}

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** "2026-12-23T09:00" interpretado en `zona` → instante UTC. */
export function fechaEnZona(local: string, zona: string): Date {
  const m = LOCAL.exec(local);
  if (!m) throw new Error(`Fecha local inválida: ${local}`);
  const [, a, me, d, h, mi] = m.map(Number) as number[];
  const supuesto = Date.UTC(a!, me! - 1, d!, h!, mi!);
  let t = supuesto - desfase(supuesto, zona);
  t = supuesto - desfase(t, zona); // segunda pasada por cambios de horario
  return new Date(t);
}

/** Instante → "YYYY-MM-DDTHH:mm" en `zona` (para <input type="datetime-local">). */
export function aLocal(d: Date, zona: string): string {
  const p = partes(d, zona);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${p.anio}-${z(p.mes)}-${z(p.dia)}T${z(p.hora)}:${z(p.minuto)}`;
}

const diaLocal = (d: Date, zona: string) => aLocal(d, zona).slice(0, 10);

/**
 * Próximo hueco libre del perfil posterior a `desde`: recorre los horarios semanales y saltea
 * los días que ya tienen una publicación del perfil. null si no hay horarios.
 */
export function proximoHueco(
  perfil: { horarios: Horario[]; zonaHoraria: string },
  ocupadas: Date[],
  desde: Date,
): Date | null {
  if (!perfil.horarios.length) return null;
  const zona = perfil.zonaHoraria;
  const diasOcupados = new Set(ocupadas.map((d) => diaLocal(d, zona)));
  const horarios = [...perfil.horarios].sort((a, b) => a.hora.localeCompare(b.hora));
  for (let i = 0; i < 120; i++) {
    const base = new Date(desde.getTime() + i * 86_400_000);
    const dia = diaLocal(base, zona);
    if (diasOcupados.has(dia)) continue;
    const semana = partes(fechaEnZona(`${dia}T12:00`, zona), zona).diaSemana;
    for (const h of horarios) {
      if (h.dia !== semana) continue;
      const candidato = fechaEnZona(`${dia}T${h.hora}`, zona);
      if (candidato.getTime() > desde.getTime()) return candidato;
    }
  }
  return null;
}
