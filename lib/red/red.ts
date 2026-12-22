// Red a domicilio: lo que se dice y lo que se calcula en pantalla. Puro, sin red ni React.
// Quien decide es el servidor (red_panel, red_falta y red_cuota_estado): aqui se pone en palabras.
import { contar, formatEUR } from '../dinero.ts';
import { urlNegocio, type Direccion } from '../negocio/enlaces.ts';
import { voz } from '../negocio/voz.ts';

export type EstadoBarbero = 'pedido' | 'formacion' | 'con_sello' | 'retirado';
export type EstadoCuota = 'sin_cuota' | 'gratis' | 'toca' | 'paga' | 'sin_pagar';
export type Falta = 'portal' | 'domicilio' | 'zona' | 'servicio' | 'horario' | 'persona';

export interface Condiciones {
  nombre?: string | null;
  cuota_cents: number;
  cuota_desde_cliente: number;
  prueba_cents: number;
  normas: string | null;
}

export interface Cuota {
  estado: EstadoCuota;
  empieza: string | null;
  paga_desde: string | null;
  /** El dia en que deja de salir si sigue sin pagar. */
  corta_el: string | null;
}

export interface BarberoDeLaRed {
  id: string;
  nombre: string | null;
  persona: string | null;
  telefono: string | null;
  correo: string | null;
  slug: string | null;
  estado: EstadoBarbero;
  visible: boolean;
  pedido_en: string;
  prueba_pedida_en: string | null;
  sello_en: string | null;
  retirado_en: string | null;
  motivo: string | null;
  falta: Falta[];
  /** Sale ahora mismo en la pagina publica. */
  sale: boolean;
  clientes: number;
  /** Citas de la red que se cancelaron o a las que no fue nadie. */
  fallidas: number;
  cuota: Cuota;
  valoracion: number | null;
  resenas: number;
}

export interface AvisoDeZona { id: string; cp: string; telefono: string; desde: string; avisado: boolean }

export interface PanelBarberia {
  papel: 'barberia';
  red: Condiciones & {
    admite: boolean; enlace_pago: string | null; max_barberos: number;
    /** La propia barberia tambien sale en la pagina, con su equipo. */
    propia: boolean; propia_falta: Falta[];
    pagan: number; pagan_cents: number;
  };
  barberos: BarberoDeLaRed[];
  avisos: AvisoDeZona[];
}

export interface ReservaDeLaRed {
  cita: string; inicio: string; estado: string; cliente: string | null; de_la_red: boolean; cp: string | null;
}

export interface PanelBarbero {
  papel: 'barbero';
  estado: EstadoBarbero;
  visible: boolean;
  motivo: string | null;
  prueba_pedida_en: string | null;
  sello_en: string | null;
  falta: Falta[];
  sale: boolean;
  red: Condiciones & { telefono: string | null; enlace_pago: string | null };
  cuota: Cuota & { clientes: number };
  reservas: ReservaDeLaRed[];
}

export interface PanelFuera { papel: null; falta: Falta[]; redes: (Condiciones & { id: string })[] }

export type PanelRed = PanelBarberia | PanelBarbero | PanelFuera;

const euros = (cents: number) => formatEUR(cents, { decimales: 'auto' });
const nuevos = (n: number) => contar(n, voz('clienta nueva', 'cliente nuevo'), voz('clientas nuevas', 'clientes nuevos'));

/** «29 € al mes + IVA». */
export function precioCuota(cents: number): string {
  return cents > 0 ? `${euros(cents)} al mes + IVA` : 'Sin cuota';
}

/** Cuando se empieza a pagar, en una frase. */
export function cuandoSePaga(c: Condiciones): string {
  if (c.cuota_cents <= 0) return 'No se paga cuota.';
  if (c.cuota_desde_cliente <= 0) return 'Se paga desde que tienes el sello.';
  return `Gratis hasta que la red te traiga ${nuevos(c.cuota_desde_cliente)}.`;
}

/** Una fecha del servidor («2027-01-14» o con hora), corta. */
export function dia(fecha: string | null | undefined): string {
  if (!fecha) return '';
  // Sin hora es un dia de calendario: leido como UTC, en America saldria el anterior.
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(fecha) ? `${fecha}T12:00:00` : fecha);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
}

/** Lo que le falta a un barbero, para quien lleva la red. */
const FALTA_CORTA: Record<Falta, string> = {
  portal: 'encender sus reservas',
  domicilio: 'encender las citas a domicilio',
  zona: 'decir a qué códigos postales va',
  servicio: 'poner un servicio con precio',
  horario: 'poner su horario',
  persona: 'quedarse solo en su equipo',
};

/** Si hay que contestarle: pide entrar o pide la prueba. */
export function espera(b: Pick<BarberoDeLaRed, 'estado' | 'prueba_pedida_en'>): boolean {
  return b.estado === 'pedido' || (b.estado === 'formacion' && b.prueba_pedida_en !== null);
}

/** La linea de debajo del nombre en la lista de la barberia. */
export function comoVa(b: BarberoDeLaRed): string {
  if (b.estado === 'pedido') return `Quiere entrar desde el ${dia(b.pedido_en)}`;
  if (b.estado === 'formacion') return b.prueba_pedida_en ? `Pide la prueba desde el ${dia(b.prueba_pedida_en)}` : 'En formación';
  if (b.estado === 'retirado') return `Sin sello desde el ${dia(b.retirado_en)}`;
  if (b.sale) return 'Sale en la página';
  if (!b.visible) return 'Ha elegido no salir';
  if (b.falta.length > 0) return `No sale: le falta ${FALTA_CORTA[b.falta[0]]}${b.falta.length > 1 ? ` y ${contar(b.falta.length - 1, 'cosa')} más` : ''}`;
  if (b.cuota.estado === 'sin_pagar') return 'No sale: no ha pagado';
  return 'No sale';
}

/** Como va la cuota, para quien la cobra. */
export function cuotaParaBarberia(c: Cuota, clientes: number, cond: Condiciones): string {
  switch (c.estado) {
    case 'sin_cuota': return 'Sin cuota';
    case 'gratis': return `Gratis: lleva ${clientes} de ${nuevos(cond.cuota_desde_cliente)}`;
    case 'toca': return `Le toca pagar desde el ${dia(c.empieza)}`;
    case 'paga': return `Paga desde el ${dia(c.paga_desde)}`;
    case 'sin_pagar': return `No ha pagado. Deja de salir el ${dia(c.corta_el)}`;
  }
}

/** Como va la cuota, para quien la paga. */
export function cuotaParaBarbero(c: Cuota, clientes: number, cond: Condiciones): string {
  switch (c.estado) {
    case 'sin_cuota': return 'No pagas cuota.';
    case 'gratis': return cond.cuota_desde_cliente > 0
      ? `Aún es gratis. Te ha traído ${clientes} de ${nuevos(cond.cuota_desde_cliente)}.`
      : 'Aún es gratis.';
    case 'toca': return `Ya te ha traído ${nuevos(clientes)}. Desde ahora son ${precioCuota(cond.cuota_cents)}.`;
    case 'paga': return `Estás al día. ${precioCuota(cond.cuota_cents)}.`;
    case 'sin_pagar': return `Falta el pago de la cuota. Si no llega, dejas de salir en la página el ${dia(c.corta_el)}.`;
  }
}

/** Los avisos juntos por codigo postal: donde hay gente esperando y no va nadie. */
export function porZona(avisos: readonly AvisoDeZona[]): { cp: string; pendientes: number; avisos: AvisoDeZona[] }[] {
  const zonas = new Map<string, AvisoDeZona[]>();
  for (const a of avisos) zonas.set(a.cp, [...(zonas.get(a.cp) ?? []), a]);
  return [...zonas].map(([cp, lista]) => ({ cp, pendientes: lista.filter((a) => !a.avisado).length, avisos: lista }))
    .sort((a, b) => b.pendientes - a.pendientes || a.cp.localeCompare(b.cp));
}

/** El enlace de pago de la barberia. En Stripe lleva el correo ya puesto: asi sabe de quien es. */
export function enlaceDePago(enlace: string | null | undefined, correo: string | null | undefined): string | null {
  if (!enlace) return null;
  try {
    const u = new URL(enlace);
    if (u.protocol !== 'https:') return null;
    if (correo && u.hostname === 'buy.stripe.com') u.searchParams.set('prefilled_email', correo);
    return u.toString();
  } catch {
    return null;
  }
}

export const enlaceParaBarberos = (origen: string) => `${origen}/acceso.html?next=red#signup`;
/**
 * Donde se pide barbero: en la web de quien da el sello, si la tiene, o en la pagina de todos. No se mira
 * `paginas.domicilio`: dice si ya hay quien vaya, y sin nadie esa pagina deja apuntarse al aviso.
 */
export function enlaceParaPedir(origen: string, marca: Direccion | null, cp?: string): string {
  const extra = cp ? `?cp=${cp}` : '';
  return marca?.dominio ? urlNegocio(marca, 'domicilio', extra) : `${origen}/barberos-a-domicilio${extra}`;
}

const FRASES: Record<string, string> = {
  red_demo: 'En la demo no se puede. Con tu cuenta, sí.',
  red_es_barberia: 'Tu negocio ya da el sello: no puede pedirlo.',
  red_cerrada: 'Esta red no admite gente nueva ahora mismo.',
  red_una_persona: 'El sello es de una sola persona. Deja activa solo tu ficha en Equipo y vuelve a pedirlo.',
  red_ya_estas: 'Ya estás en una red.',
  red_no_estas: 'Ya no estás en esa red.',
  red_no_toca: 'Esto ha cambiado mientras mirabas. Ya lo ves al día.',
  red_no_es_tuyo: 'Esa persona ya no está en tu red.',
  red_no_das_sello: 'Tu negocio no lleva ninguna red.',
  red_sin_comprobar: 'Antes de dar el sello hay que comprobar las cuatro cosas.',
  red_sin_sitio: 'Has llegado al máximo de barberos. Escríbenos y lo ampliamos.',
  red_sin_motivo: 'Escribe el motivo: es lo que va a leer.',
  red_dato: 'Revisa los números y el enlace de pago. El enlace empieza por https://',
  suscripcion_inactiva: 'Tu prueba de Mecha ha terminado. Escríbenos y la abrimos para que puedas entrar.',
  solo_gestor: 'Esto lo hace quien lleva el negocio.',
};

/** El codigo que lanza el servidor, en una frase. Null si no es uno de la red. */
export function fraseDe(error: unknown): string | null {
  const texto = String((error as { message?: unknown } | null)?.message ?? error ?? '');
  const codigo = Object.keys(FRASES).find((c) => texto.includes(c));
  return codigo ? FRASES[codigo] : null;
}
