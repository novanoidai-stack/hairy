// Lo que el inspector y el compositor le enseñan a una persona: dónde colocarse,
// cómo leer un cambio del historial y qué dice el reloj de una fase. Puro.
import { ETIQUETA_FASE, type FaseCita } from './estadoCita.ts';
import type { CitaFase } from './citaFases.ts';
import { hhmm, MIN } from './reglasCita.ts';
import { local } from '../negocio/local.ts';

// --- Donde se abre el compositor --------------------------------------------

export interface Punto {
  x: number;
  y: number;
}

export interface Medidas {
  ancho: number;
  alto: number;
}

export interface Lienzo {
  ancho: number;
  alto: number;
  /** Lo que ocupa la barra superior. */
  arriba: number;
  /** Lo que ocupa el inspector si esta abierto. */
  derecha: number;
}

export interface Colocacion {
  left: number;
  top: number;
  lado: 'derecha' | 'izquierda';
}

const MARGEN = 12;
const SEPARACION = 16;

/**
 * Junto al hueco, sin taparlo: a su derecha si cabe, a la izquierda si no, y nunca
 * fuera de la pantalla ni debajo de la barra o del inspector. La altura se ajusta
 * para que el panel entero se vea: mejor subirlo que obligar a hacer scroll.
 */
export function colocarJuntoAlHueco(punto: Punto | null, panel: Medidas, lienzo: Lienzo): Colocacion {
  const limiteDerecho = lienzo.ancho - lienzo.derecha - MARGEN;
  const topMin = lienzo.arriba + MARGEN;
  const topMax = Math.max(topMin, lienzo.alto - panel.alto - MARGEN);
  if (!punto) {
    // Sin hueco (botón «Nueva cita», atajo de teclado): pegado arriba a la derecha.
    return {
      left: Math.max(MARGEN, limiteDerecho - panel.ancho),
      top: topMin,
      lado: 'izquierda',
    };
  }
  const top = Math.min(topMax, Math.max(topMin, punto.y - 40));
  const aLaDerecha = punto.x + SEPARACION;
  if (aLaDerecha + panel.ancho <= limiteDerecho) return { left: aLaDerecha, top, lado: 'derecha' };
  const aLaIzquierda = punto.x - SEPARACION - panel.ancho;
  if (aLaIzquierda >= MARGEN) return { left: aLaIzquierda, top, lado: 'izquierda' };
  // No cabe a ningun lado: se centra en lo que queda libre.
  return {
    left: Math.max(MARGEN, Math.round((limiteDerecho + MARGEN - panel.ancho) / 2)),
    top,
    lado: 'izquierda',
  };
}

// --- El historial, en palabras ------------------------------------------------

export interface FilaHistorial {
  campo: string;
  valor_anterior?: string | null;
  valor_nuevo?: string | null;
  motivo?: string | null;
  created_at: string;
}

export interface FraseHistorial {
  que: string;
  detalle: string;
  cuando: string;
}

const ETIQUETA_CAMPO: Record<string, string> = {
  inicio: 'Hora',
  fin: 'Hora de fin',
  profesional_id: 'Profesional',
  estado: 'Estado',
  cierre_salon: local('Cierre del salón'),
  llegada: 'Llegada',
};

const ESTADO_LEGIBLE: Record<string, string> = {
  pendiente: 'Sin confirmar',
  confirmada: 'Confirmada',
  completada: 'Terminada',
  cancelada: 'Cancelada',
  no_presentada: 'No vino',
};

const ES_FECHA = /^\d{4}-\d{2}-\d{2}T/;

function fechaCorta(d: Date): string {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function valorLegible(
  campo: string,
  valor: string | null | undefined,
  profesionales: Array<{ id: string; nombre?: string | null }>,
): string {
  if (!valor) return '';
  if (campo === 'profesional_id') {
    return profesionales.find((p) => p.id === valor)?.nombre ?? 'Otro profesional';
  }
  if (campo === 'estado') return ESTADO_LEGIBLE[valor] ?? valor;
  if (ES_FECHA.test(valor)) {
    const d = new Date(valor);
    return Number.isNaN(d.getTime()) ? valor : `${fechaCorta(d)} ${hhmm(d)}`;
  }
  return valor;
}

/**
 * «Hora: 06/11 10:00 → 06/11 10:30». Antes se enseñaba el valor crudo de la base
 * de datos, o sea una fecha ISO o el uuid de un profesional.
 */
export function fraseHistorial(
  h: FilaHistorial,
  profesionales: Array<{ id: string; nombre?: string | null }>,
): FraseHistorial {
  const antes = valorLegible(h.campo, h.valor_anterior, profesionales);
  const despues = valorLegible(h.campo, h.valor_nuevo, profesionales);
  const cambio = antes && despues ? `${antes} → ${despues}` : despues || antes;
  const motivo = h.motivo && h.motivo !== 'Edicion manual' ? h.motivo : '';
  const d = new Date(h.created_at);
  return {
    que: ETIQUETA_CAMPO[h.campo] ?? h.campo,
    detalle: [cambio, motivo].filter(Boolean).join(' · '),
    cuando: `${fechaCorta(d)} ${hhmm(d)}`,
  };
}

// --- El reloj de una fase ---------------------------------------------------

export type Reloj =
  | { tipo: 'sin_empezar' }
  | { tipo: 'corriendo'; transcurridoMin: number; restanteMin: number; planMin: number }
  | { tipo: 'pasado'; pasadoMin: number; planMin: number }
  | { tipo: 'cerrado'; realMin: number; desvioMin: number; planMin: number };

const minutosDe = (a: string, b: string) =>
  Math.round((new Date(b).getTime() - new Date(a).getTime()) / MIN);

export function relojDeFase(fase: CitaFase, ahoraMs: number): Reloj {
  const planMin = minutosDe(fase.inicio, fase.fin);
  if (!fase.iniciada_at) return { tipo: 'sin_empezar' };
  if (fase.cerrada_at) {
    const realMin = minutosDe(fase.iniciada_at, fase.cerrada_at);
    return { tipo: 'cerrado', realMin, desvioMin: realMin - planMin, planMin };
  }
  const transcurridoMin = Math.floor((ahoraMs - new Date(fase.iniciada_at).getTime()) / MIN);
  const restanteMin = planMin - transcurridoMin;
  if (restanteMin < 0) return { tipo: 'pasado', pasadoMin: -restanteMin, planMin };
  return { tipo: 'corriendo', transcurridoMin, restanteMin, planMin };
}

/**
 * Se puede mover la frontera entre esta fase y la siguiente. `mover_frontera_fase`
 * rechaza cualquier lado que este en marcha, y sin ids son fases provisionales.
 */
export function fronteraMovible(fases: CitaFase[], i: number): boolean {
  const a = fases[i];
  const b = fases[i + 1];
  if (!a || !b || !a.id || !b.id) return false;
  const abierta = (f: CitaFase) => !!f.iniciada_at && !f.cerrada_at;
  return !abierta(a) && !abierta(b);
}

/** Cada fase necesita al menos 5 minutos, como exige la RPC. */
export function fronteraValida(fase: CitaFase, siguiente: CitaFase, deltaMin: number): string | null {
  const nueva = new Date(fase.fin).getTime() + deltaMin * MIN;
  const minima = 5 * MIN;
  if (nueva - new Date(fase.inicio).getTime() < minima) return null;
  if (new Date(siguiente.fin).getTime() - nueva < minima) return null;
  return new Date(nueva).toISOString();
}

/** Para las citas que aun no tienen filas en cita_fases. */
export function fasesProvisionales(cita: {
  inicio: string;
  fin: string;
  fin_activa?: string | null;
  fin_espera?: string | null;
}): CitaFase[] {
  const { inicio, fin, fin_activa: finActiva, fin_espera: finEspera } = cita;
  if (finActiva && finEspera && new Date(finEspera) > new Date(finActiva)) {
    const fases: CitaFase[] = [
      { orden: 1, tipo: 'activa', inicio, fin: finActiva, etiqueta: 'Aplicación' },
      { orden: 2, tipo: 'reposo', inicio: finActiva, fin: finEspera, etiqueta: 'Reposo técnico' },
    ];
    if (new Date(fin) > new Date(finEspera)) {
      fases.push({ orden: 3, tipo: 'activa', inicio: finEspera, fin, etiqueta: 'Lavado y peinado' });
    }
    return fases;
  }
  return [{ orden: 1, tipo: 'activa', inicio, fin, etiqueta: 'Servicio' }];
}

/** La BD guarda etiquetas sin tilde por el sembrado de fases. */
export function etiquetaDeFase(fase: CitaFase): string {
  const texto = fase.etiqueta?.trim();
  if (texto) {
    const conTilde: Record<string, string> = {
      Aplicacion: 'Aplicación',
      'Reposo tecnico': 'Reposo técnico',
    };
    return conTilde[texto] ?? texto;
  }
  if (fase.tipo === 'reposo') return 'Reposo';
  if (fase.tipo === 'transicion') return 'Transición';
  return 'Trabajo';
}

// --- Alergias -------------------------------------------------------------

/**
 * El texto de alergias, si dice algo. En las fichas hay «Ninguna conocida.» y
 * variantes: enseñar eso en el aviso de arriba del todo lo convierte en ruido, y un
 * aviso que siempre esta deja de leerse justo el dia que importa.
 */
export function alergiaQueImporta(texto?: string | null): string | null {
  const t = (texto ?? '').trim();
  if (!t) return null;
  return /^(ningun[ao]s?|no tiene|sin alergias?|no|n\/a|nada)\b[^,;]*\.?$/i.test(t) ? null : t;
}

/** La frase del aviso, sin repetir la palabra si la ficha ya la trae. */
export function fraseAlergia(texto: string): string {
  return /^alerg/i.test(texto) ? texto : `Alergia: ${texto}`;
}

/**
 * El aviso en dos tiempos: lo que tiene, que se lee de un vistazo, y el detalle. Corta
 * en el primer punto seguido de mayuscula para no partir fechas ni abreviaturas.
 */
export function partesAlergia(texto: string): { titular: string; resto: string } {
  const frase = fraseAlergia(texto).trim();
  const corte = frase.search(/\.\s+[A-ZÁÉÍÓÚÑ]/);
  if (corte < 0) return { titular: frase, resto: '' };
  return { titular: frase.slice(0, corte + 1), resto: frase.slice(corte + 1).trim() };
}

// --- Resumen del estado ---------------------------------------------------

/** Clase CSS de la forma: el mismo vocabulario que la cita en la rejilla. */
export function claseForma(fase: FaseCita): string {
  return `cita-forma cita-forma--${fase}`;
}

export function etiquetaForma(fase: FaseCita): string {
  return ETIQUETA_FASE[fase];
}
