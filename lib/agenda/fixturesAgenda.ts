// Citas de prueba para los tests de la agenda: horas del mismo dia, para que los
// casos se lean como en la rejilla.

export const DIA = new Date(2026, 10, 6);

export const iso = (hhmm: string, dia: Date = DIA): string => {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(dia);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

export interface CitaPrueba {
  id: string;
  inicio: string;
  fin: string;
  fin_activa?: string | null;
  fin_espera?: string | null;
  estado?: string | null;
  profesional_id: string;
  cita_fases?: any[] | null;
  grupo_id?: string | null;
  orden_en_grupo?: number | null;
  cliente_id?: string | null;
  servicio_id?: string | null;
  cobrada?: boolean | null;
  [campo: string]: unknown;
}

/** Cita simple de una sola fase. */
export function cita(id: string, ini: string, fin: string, extra: Partial<CitaPrueba> = {}): CitaPrueba {
  return { id, inicio: iso(ini), fin: iso(fin), estado: 'confirmada', profesional_id: 'p1', ...extra };
}

/** Tinte: activa, reposo y activa. */
export function tinte(
  id: string,
  ini: string,
  finActiva: string,
  finEspera: string,
  fin: string,
  extra: Partial<CitaPrueba> = {},
): CitaPrueba {
  return {
    id,
    inicio: iso(ini),
    fin_activa: iso(finActiva),
    fin_espera: iso(finEspera),
    fin: iso(fin),
    estado: 'confirmada',
    profesional_id: 'p1',
    ...extra,
  };
}

export function fase(orden: number, tipo: string, ini: string, fin: string, extra: Record<string, unknown> = {}) {
  return { id: `f${orden}`, orden, tipo, inicio: iso(ini), fin: iso(fin), ...extra };
}
