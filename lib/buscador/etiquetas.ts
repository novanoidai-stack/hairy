// Lo que dicen los botones y los textos que llegan del asistente.
//
// Regla de la casa: el boton dice lo que pasa al pulsarlo. "Confirmar" a secas no vale cuando va a
// tocar tres citas: tiene que leerse sin mirar el resto de la pantalla.

import { voz } from '../negocio/voz';

type AccionSuelta = {
  tipo: string;
  resumen?: string;
  citas?: { id: string; label: string }[];
  movimientos?: { nuevo_inicio: string; nuevo_fin: string; cliente_nombre: string }[];
  profesionales?: { id: string; nombre: string }[];
  dia?: string;
  hora_inicio?: string;
  hora_fin?: string;
  comision_pct?: number;
  total_cents?: number;
  cliente_nombre?: string | null;
};

const LARGO_MAXIMO = 64;

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

export function etiquetaConfirmar(accion: unknown): string {
  const a = (accion ?? {}) as AccionSuelta;
  const n = a.citas?.length ?? 0;
  switch (a.tipo) {
    case 'confirmar_citas': return `Confirmar ${plural(n, 'cita', 'citas')}`;
    case 'reenviar_confirmacion': return `Reenviar el aviso a ${plural(n, voz('clienta', 'cliente'), voz('clientas', 'clientes'))}`;
    case 'crear_presupuesto': {
      const total = a.total_cents != null ? ` de ${(a.total_cents / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })} €` : '';
      return `Crear presupuesto${total}`;
    }
    case 'crear_cita': return a.cliente_nombre ? `Crear la cita de ${a.cliente_nombre}` : 'Crear la cita';
    case 'optimizar_agenda': return `Mover ${plural(a.movimientos?.length ?? 0, 'cita', 'citas')}`;
    case 'bulk_editar_horarios': return `Cambiar el horario a ${plural(a.profesionales?.length ?? 0, 'persona', 'personas')}`;
    case 'bulk_editar_comisiones': return `Cambiar la comisión a ${plural(a.profesionales?.length ?? 0, 'persona', 'personas')}`;
    default: {
      const r = sinMarca(a.resumen ?? '').trim();
      if (r && r.length <= LARGO_MAXIMO) return r;
      return 'Aplicar este cambio';
    }
  }
}

function hhmm(iso: string): string {
  try { return new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; }
}

// A que afecta, una linea por cosa. Lo que se ve antes de pulsar.
export function lineasDeAccion(accion: unknown): string[] {
  const a = (accion ?? {}) as AccionSuelta;
  if (a.movimientos?.length) {
    return [...a.movimientos]
      .sort((x, y) => x.nuevo_inicio.localeCompare(y.nuevo_inicio))
      .map((m) => `${hhmm(m.nuevo_inicio)}–${hhmm(m.nuevo_fin)} · ${m.cliente_nombre || 'Cita'}`);
  }
  if (a.tipo === 'bulk_editar_horarios') {
    return [`${a.dia} de ${a.hora_inicio} a ${a.hora_fin}`, ...(a.profesionales ?? []).map((p) => p.nombre)];
  }
  if (a.tipo === 'bulk_editar_comisiones') {
    return [`${a.comision_pct} %`, ...(a.profesionales ?? []).map((p) => p.nombre)];
  }
  return (a.citas ?? []).map((c) => c.label);
}

// El asistente lleva un nombre propio en sus respuestas y en algunas pantallas. En la interfaz no
// aparece: lo que resuelve se llama Mecha, y si no hace falta decir nada, no se dice.
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function sinMarca(texto: string): string {
  return (texto ?? '')
    .replace(/✨\s*/g, '')
    .replace(/\s*\(IA\)/g, '')
    .replace(/\s+con IA\b/g, '')
    .replace(/\bChispa\b/g, 'Mecha')
    // Los resumenes del servidor traen la fecha como se guarda: "del 2026-11-07".
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, _a, mes, dia) => {
      const nombre = MESES[Number(mes) - 1];
      return nombre ? `${Number(dia)} de ${nombre}` : m;
    });
}
