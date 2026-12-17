// La cartera: lo que el salon sabe de cada clienta de un vistazo.
//
// Antes esto se calculaba en la pantalla y estaba mal en cuatro sitios a la vez:
//  - "visitas" contaba TODAS las citas, tambien las futuras y las canceladas.
//  - "gastado" sumaba el precio de tarifa de esas citas, aunque no vinieran.
//  - "ultima visita" era la ultima cita, que podia ser la de la semana que viene.
//  - Las citas se pedian sin paginar: PostgREST corta en 1.000 filas, asi que en un
//    salon con historia las cuentas salian cortas sin que nada avisara.
// Y las fichas importadas (Booksy y similares) salian con 0 visitas aunque traian
// su historia en clientes.total_visitas y clientes.ultima_visita: en el salon real
// mas grande son 792 de 923. Aqui manda lo que sea mayor, lo importado o lo real.
//
// La RPC cartera_clientes() devuelve FilaCartera ya calculada en la BD.
// `agregarCartera` hace lo mismo en el navegador mientras esa migracion no este
// aplicada, y es ademas la definicion que la RPC tiene que respetar.
// Modulo puro: `deno test lib/clientes/`.
import { indexar, type IndiceBusqueda } from './busqueda.ts';
import { voz } from '../negocio/voz.ts';

const DIA_MS = 86400000;

export interface FilaCartera {
  id: string;
  nombre: string;
  telefono: string | null;
  email: string | null;
  fecha_nacimiento: string | null;
  alergias: string | null;
  etiquetas: string[];
  bloqueado: boolean;
  frecuencia_dias: number | null;
  creado_en: string | null;
  /** Dias distintos con alguna cita completada, o lo importado si es mayor. */
  visitas: number;
  primera_visita: string | null;
  ultima_visita: string | null;
  ultimo_servicio_id: string | null;
  ultimo_profesional_id: string | null;
  servicio_habitual_id: string | null;
  profesional_habitual_id: string | null;
  proxima_cita_id: string | null;
  proxima_inicio: string | null;
  proxima_servicio_id: string | null;
  proxima_profesional_id: string | null;
  /** Lo cobrado de verdad, sin propinas. */
  gasto_cents: number;
  tickets: number;
  ticket_medio_cents: number | null;
  no_shows: number;
  cancelaciones_tardias: number;
  bono_sesiones: number;
}

export type Momento = 'con_cita' | 'al_dia' | 'le_toca' | 'se_va' | 'dormida' | 'sin_visitas';
export type Tipo = 'mejor' | 'habitual' | 'nueva';
export type NivelFiabilidad = 'bajo' | 'medio' | 'alto';

export interface ClienteCartera extends FilaCartera {
  indice: IndiceBusqueda;
  /** Dias desde la ultima visita. null si nunca ha venido. */
  dias: number | null;
  momento: Momento;
  tipo: Tipo;
  riesgo: NivelFiabilidad;
  /** Dias hasta su cumpleanos. null si no se sabe. */
  cumpleEn: number | null;
}

// --- Fechas -----------------------------------------------------------------

/** Medianoche local de una fecha. 'YYYY-MM-DD' no se interpreta como UTC: eso mueve el dia. */
export function diaLocal(valor: string | Date): Date {
  if (valor instanceof Date) return new Date(valor.getFullYear(), valor.getMonth(), valor.getDate());
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(valor);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function claveDia(valor: string | Date): string {
  const d = diaLocal(valor);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Dias enteros de `desde` a `hasta`. Con round: un cambio de hora no resta un dia. */
export function diasEntre(desde: string | Date, hasta: string | Date): number {
  return Math.round((diaLocal(hasta).getTime() - diaLocal(desde).getTime()) / DIA_MS);
}

/** Dias hasta el proximo cumpleanos. El 29 de febrero se celebra el 1 de marzo si no es bisiesto. */
export function diasHastaCumple(fecha: string | null | undefined, hoy: Date): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha ?? '');
  if (!m) return null;
  const mes = Number(m[2]) - 1;
  const dia = Number(m[3]);
  const h = diaLocal(hoy);
  let proximo = new Date(h.getFullYear(), mes, dia);
  if (proximo.getTime() < h.getTime()) proximo = new Date(h.getFullYear() + 1, mes, dia);
  return diasEntre(h, proximo);
}

// --- Cuanto hace ------------------------------------------------------------

export function haceTexto(dias: number | null): string {
  if (dias === null) return 'Nunca';
  if (dias <= 0) return 'Hoy';
  if (dias === 1) return 'Ayer';
  if (dias < 14) return `Hace ${dias} días`;
  if (dias < 60) return `Hace ${Math.round(dias / 7)} semanas`;
  if (dias < 365) return `Hace ${Math.round(dias / 30.44)} meses`;
  const anios = Math.round(dias / 365.25);
  return anios === 1 ? 'Hace un año' : `Hace ${anios} años`;
}

/** 1.240 € y 62,50 €. Intl no agrupa los millares de cuatro cifras en es-ES. */
export function euros(cents: number | null | undefined): string {
  const c = Math.round(Number(cents) || 0);
  const entero = Math.trunc(Math.abs(c) / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const resto = Math.abs(c) % 100;
  return `${c < 0 ? '-' : ''}${entero}${resto ? `,${String(resto).padStart(2, '0')}` : ''} €`;
}

// --- Momento de cada clienta ------------------------------------------------

/** Por encima de esto ya no se retrasa: se esta yendo. Mismo umbral que la RPC de fuga. */
export const FACTOR_SE_VA = 1.4;
/** Por encima de esto se ha ido. Mantiene corta la lista de a quien merece la pena llamar. */
export const FACTOR_DORMIDA = 3;
/** Sin ritmo conocido, cuantos dias sin venir la dan por dormida. */
export const DIAS_DORMIDA_SIN_RITMO = 90;

/**
 * Menos de 2 dias de media no es un ciclo: es la ficha generica de "sin cita", donde se
 * acumulan visitas de mucha gente distinta. Decir "vuelve cada 0 dias" no significa nada.
 */
export function ritmoFiable(frecuencia: number | null | undefined): number | null {
  return frecuencia != null && frecuencia >= 2 ? frecuencia : null;
}

export function momentoDe(c: Pick<FilaCartera, 'proxima_inicio' | 'frecuencia_dias' | 'visitas'>, dias: number | null): Momento {
  if (c.proxima_inicio) return 'con_cita';
  if (dias === null) return 'sin_visitas';
  const f = ritmoFiable(c.frecuencia_dias);
  if (f === null) return dias > DIAS_DORMIDA_SIN_RITMO ? 'dormida' : 'al_dia';
  if (dias < f) return 'al_dia';
  if (dias <= f * FACTOR_SE_VA) return 'le_toca';
  if (dias <= f * FACTOR_DORMIDA) return 'se_va';
  return 'dormida';
}

export function tipoDe(visitas: number, gastoCents: number): Tipo {
  if (visitas > 10 || gastoCents > 50000) return 'mejor';
  if (visitas >= 3) return 'habitual';
  return 'nueva';
}

/** Mismo calculo que la RPC clientes_riesgo_no_show. Sin colores de alarma: solo lo ve el equipo. */
export function riesgoDe(noShows: number, tardias: number, visitas: number): NivelFiabilidad {
  const puntos = Math.min(100, noShows * 35 + tardias * 15 + (visitas < 2 ? 10 : 0));
  if (puntos >= 50) return 'alto';
  if (puntos >= 20) return 'medio';
  return 'bajo';
}

export function fiabilidadTexto(noShows: number, tardias: number): string {
  if (noShows === 0 && tardias === 0) return 'Nunca ha fallado';
  const partes: string[] = [];
  if (noShows > 0) partes.push(noShows === 1 ? 'Faltó una vez sin avisar' : `Faltó ${noShows} veces sin avisar`);
  if (tardias > 0) {
    const t = tardias === 1 ? 'canceló una vez a última hora' : `canceló ${tardias} veces a última hora`;
    partes.push(partes.length ? t : t[0].toUpperCase() + t.slice(1));
  }
  return partes.join(' y ');
}

/** La frase que explica el ritmo. Vacia si no hay nada que decir. */
export function ritmoTexto(c: Pick<ClienteCartera, 'momento' | 'dias' | 'frecuencia_dias'>): string {
  const f = ritmoFiable(c.frecuencia_dias);
  const d = c.dias;
  switch (c.momento) {
    case 'le_toca': return `Le toca ya: lleva ${d} días y suele venir cada ${f}`;
    case 'se_va': return `Se está yendo: lleva ${d} días y suele venir cada ${f}`;
    case 'dormida': return d === null ? 'Todavía no ha venido' : `${haceTexto(d)} que no viene`;
    case 'al_dia': {
      if (f === null || d === null) return '';
      const faltan = f - d;
      return faltan === 1 ? 'Le toca mañana' : `Le toca en ${faltan} días`;
    }
    case 'sin_visitas': return 'Todavía no ha venido';
    default: return '';
  }
}

export function enriquecer(f: FilaCartera, hoy: Date): ClienteCartera {
  const dias = f.ultima_visita ? diasEntre(f.ultima_visita, hoy) : null;
  return {
    ...f,
    indice: indexar(f),
    dias,
    momento: momentoDe(f, dias),
    tipo: tipoDe(f.visitas, f.gasto_cents),
    riesgo: riesgoDe(f.no_shows, f.cancelaciones_tardias, f.visitas),
    cumpleEn: diasHastaCumple(f.fecha_nacimiento, hoy),
  };
}

// --- Filtros y orden --------------------------------------------------------

export type FiltroId =
  | 'todas' | 'les_toca' | 'se_van' | 'dormidas' | 'fallan'
  | 'mejores' | 'habituales' | 'nuevas' | 'cumple' | 'alergias' | 'con_bono' | 'sin_telefono' | 'bloqueadas';

export const FILTROS: { id: FiltroId; etiqueta: string; aLaVista: boolean }[] = [
  { id: 'todas', etiqueta: voz('Todas', 'Todos'), aLaVista: true },
  { id: 'les_toca', etiqueta: 'Les toca', aLaVista: true },
  { id: 'se_van', etiqueta: 'Se van', aLaVista: true },
  { id: 'dormidas', etiqueta: voz('Dormidas', 'Dormidos'), aLaVista: true },
  { id: 'mejores', etiqueta: 'Mejores', aLaVista: false },
  { id: 'habituales', etiqueta: 'Habituales', aLaVista: false },
  { id: 'nuevas', etiqueta: voz('Nuevas', 'Nuevos'), aLaVista: false },
  { id: 'fallan', etiqueta: 'Fallan', aLaVista: false },
  { id: 'cumple', etiqueta: 'Cumplen esta semana', aLaVista: false },
  { id: 'alergias', etiqueta: 'Con alergias', aLaVista: false },
  { id: 'con_bono', etiqueta: 'Con bono', aLaVista: false },
  { id: 'sin_telefono', etiqueta: 'Sin teléfono', aLaVista: false },
  { id: 'bloqueadas', etiqueta: 'Bloqueadas', aLaVista: false },
];

/** Enlaces viejos (avisos, briefing): ?filtro=fuga sigue llevando a su sitio. */
export function filtroDesdeUrl(valor: string | null | undefined): FiltroId | null {
  const antiguos: Record<string, FiltroId> = { fuga: 'se_van', recompra: 'les_toca', inactivas: 'dormidas', riesgo: 'fallan' };
  if (!valor) return null;
  if (antiguos[valor]) return antiguos[valor];
  return FILTROS.some((f) => f.id === valor) ? (valor as FiltroId) : null;
}

export function pasaFiltro(c: ClienteCartera, f: FiltroId): boolean {
  switch (f) {
    case 'todas': return true;
    case 'les_toca': return c.momento === 'le_toca';
    case 'se_van': return c.momento === 'se_va';
    case 'dormidas': return c.momento === 'dormida';
    case 'fallan': return c.riesgo !== 'bajo' && (c.no_shows > 0 || c.cancelaciones_tardias > 0);
    case 'mejores': return c.tipo === 'mejor';
    case 'habituales': return c.tipo === 'habitual';
    case 'nuevas': return c.tipo === 'nueva';
    case 'cumple': return c.cumpleEn !== null && c.cumpleEn <= 7;
    case 'alergias': return !!c.alergias?.trim();
    case 'con_bono': return c.bono_sesiones > 0;
    case 'sin_telefono': return !c.telefono?.trim();
    case 'bloqueadas': return c.bloqueado;
  }
}

export function contarFiltros(lista: ClienteCartera[]): Record<FiltroId, number> {
  const r = Object.fromEntries(FILTROS.map((f) => [f.id, 0])) as Record<FiltroId, number>;
  for (const c of lista) for (const f of FILTROS) if (pasaFiltro(c, f.id)) r[f.id]++;
  return r;
}

export type Orden = 'nombre' | 'reciente' | 'gasto' | 'visitas';

export const ORDENES: { id: Orden; etiqueta: string }[] = [
  { id: 'nombre', etiqueta: 'Por nombre' },
  { id: 'reciente', etiqueta: 'Última visita' },
  { id: 'gasto', etiqueta: 'Qué gasta' },
  { id: 'visitas', etiqueta: 'Más visitas' },
];

export function ordenar(lista: ClienteCartera[], orden: Orden): ClienteCartera[] {
  const copia = [...lista];
  const nombre = (a: ClienteCartera, b: ClienteCartera) => a.indice.nombre.localeCompare(b.indice.nombre, 'es');
  if (orden === 'nombre') return copia.sort(nombre);
  if (orden === 'reciente') return copia.sort((a, b) => (a.dias ?? 1e9) - (b.dias ?? 1e9) || nombre(a, b));
  if (orden === 'gasto') return copia.sort((a, b) => b.gasto_cents - a.gasto_cents || nombre(a, b));
  return copia.sort((a, b) => b.visitas - a.visitas || nombre(a, b));
}

// --- Agregado sin la RPC ----------------------------------------------------

export interface FilaClienteBase {
  id: string;
  nombre: string | null;
  telefono: string | null;
  email: string | null;
  fecha_nacimiento: string | null;
  alergias: string | null;
  etiquetas: string[] | null;
  bloqueado: boolean | null;
  frecuencia_dias: number | null;
  total_visitas: number | null;
  primera_visita: string | null;
  ultima_visita: string | null;
  ticket_medio: number | null;
  created_at: string | null;
}

export interface FilaCitaBase {
  id: string;
  cliente_id: string | null;
  inicio: string;
  estado: string | null;
  servicio_id: string | null;
  profesional_id: string | null;
  modificado_at?: string | null;
  updated_at?: string | null;
}

export interface FilaCobroBase {
  cliente_id: string | null;
  total_cents: number;
  propina_cents: number | null;
  estado: string;
}

export interface FilaBonoBase {
  cliente_id: string;
  sesiones_disponibles: number;
  estado: string;
}

/** El que mas se repite. En un empate gana el id menor, igual que en cartera_clientes(). */
function masFrecuente(cuenta: Map<string, number>): string | null {
  let mejor: string | null = null;
  let n = 0;
  for (const [id, veces] of cuenta) {
    if (veces > n || (veces === n && mejor !== null && id < mejor)) { mejor = id; n = veces; }
  }
  return mejor;
}

function maxFecha(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

function minFecha(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}

const ACTIVAS = new Set(['pendiente', 'confirmada']);
const HORAS_24 = 24 * 3600000;

export function agregarCartera(
  clientes: FilaClienteBase[],
  citas: FilaCitaBase[],
  cobros: FilaCobroBase[],
  bonos: FilaBonoBase[],
  ahora: Date,
): FilaCartera[] {
  type Acum = {
    dias: Set<string>; ultima: FilaCitaBase | null; primera: string | null; proxima: FilaCitaBase | null;
    noShows: number; tardias: number; servicios: Map<string, number>; profesionales: Map<string, number>;
  };
  const porCliente = new Map<string, Acum>();
  const acum = (id: string): Acum => {
    let a = porCliente.get(id);
    if (!a) {
      a = { dias: new Set(), ultima: null, primera: null, proxima: null, noShows: 0, tardias: 0, servicios: new Map(), profesionales: new Map() };
      porCliente.set(id, a);
    }
    return a;
  };
  const ahoraMs = ahora.getTime();

  for (const c of citas) {
    if (!c.cliente_id) continue;
    const a = acum(c.cliente_id);
    const inicioMs = new Date(c.inicio).getTime();
    if (c.estado === 'completada') {
      a.dias.add(claveDia(c.inicio));
      if (!a.ultima || c.inicio > a.ultima.inicio) a.ultima = c;
      a.primera = minFecha(a.primera, c.inicio);
      if (c.servicio_id) a.servicios.set(c.servicio_id, (a.servicios.get(c.servicio_id) ?? 0) + 1);
      if (c.profesional_id) a.profesionales.set(c.profesional_id, (a.profesionales.get(c.profesional_id) ?? 0) + 1);
    } else if (c.estado === 'no_presentada') {
      a.noShows++;
    } else if (c.estado === 'cancelada') {
      const marca = c.modificado_at ?? c.updated_at;
      if (marca && Math.abs(new Date(marca).getTime() - inicioMs) <= HORAS_24) a.tardias++;
    }
    if (ACTIVAS.has(c.estado ?? '') && inicioMs > ahoraMs && (!a.proxima || c.inicio < a.proxima.inicio)) a.proxima = c;
  }

  const dinero = new Map<string, { cents: number; tickets: number }>();
  for (const co of cobros) {
    if (!co.cliente_id || co.estado !== 'completado') continue;
    const d = dinero.get(co.cliente_id) ?? { cents: 0, tickets: 0 };
    // total_cents YA incluye la propina: lo que gasta en el salon es sin ella.
    d.cents += co.total_cents - (co.propina_cents ?? 0);
    d.tickets += 1;
    dinero.set(co.cliente_id, d);
  }

  const sesiones = new Map<string, number>();
  for (const b of bonos) {
    if (b.estado !== 'activo') continue;
    sesiones.set(b.cliente_id, (sesiones.get(b.cliente_id) ?? 0) + b.sesiones_disponibles);
  }

  return clientes.map((cl) => {
    const a = porCliente.get(cl.id);
    const d = dinero.get(cl.id);
    const ultimaReal = a?.ultima ? claveDia(a.ultima.inicio) : null;
    const primeraReal = a?.primera ? claveDia(a.primera) : null;
    const importado = cl.ticket_medio != null && cl.ticket_medio > 0 ? Math.round(cl.ticket_medio * 100) : null;
    return {
      id: cl.id,
      nombre: cl.nombre ?? '',
      telefono: cl.telefono,
      email: cl.email,
      fecha_nacimiento: cl.fecha_nacimiento,
      alergias: cl.alergias,
      etiquetas: cl.etiquetas ?? [],
      bloqueado: !!cl.bloqueado,
      frecuencia_dias: cl.frecuencia_dias,
      creado_en: cl.created_at,
      visitas: Math.max(cl.total_visitas ?? 0, a?.dias.size ?? 0),
      primera_visita: minFecha(cl.primera_visita, primeraReal),
      ultima_visita: maxFecha(cl.ultima_visita, ultimaReal),
      ultimo_servicio_id: a?.ultima?.servicio_id ?? null,
      ultimo_profesional_id: a?.ultima?.profesional_id ?? null,
      servicio_habitual_id: a ? masFrecuente(a.servicios) : null,
      profesional_habitual_id: a ? masFrecuente(a.profesionales) : null,
      proxima_cita_id: a?.proxima?.id ?? null,
      proxima_inicio: a?.proxima?.inicio ?? null,
      proxima_servicio_id: a?.proxima?.servicio_id ?? null,
      proxima_profesional_id: a?.proxima?.profesional_id ?? null,
      gasto_cents: d?.cents ?? 0,
      tickets: d?.tickets ?? 0,
      ticket_medio_cents: d && d.tickets > 0 ? Math.round(d.cents / d.tickets) : importado,
      no_shows: a?.noShows ?? 0,
      cancelaciones_tardias: a?.tardias ?? 0,
      bono_sesiones: sesiones.get(cl.id) ?? 0,
    };
  });
}
