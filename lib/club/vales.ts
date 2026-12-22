// Que vale se puede usar en que cobro, cuanto quita y, si no se puede, por que. Puro.
//
// El servidor (club_cobrar_con_vale) comprueba de quien es el vale y que siga vivo, y nada mas: acepta el
// descuento que le llegue. Que case con lo que se cobra y que no quite de mas se decide aqui.
import { repartirDescuento } from '../caja/ticket.ts';
import { formatEUR } from '../dinero.ts';
import { voz } from '../negocio/voz.ts';
import type { ValeClub } from './tipos.ts';

export type ValeConDueno = ValeClub & { cliente_id: string | null; cliente: string | null };

export interface CitaDelTicket {
  id: string;
  clienteId: string | null;
  servicioId: string | null;
  nombre: string;
  /** El precio del servicio, corregido o no, sin descontar la senal. */
  precioCents: number;
  senalCents: number;
  addonsCents: number;
}

export interface LineaDelTicket {
  tipo: 'servicio' | 'producto' | 'suplemento';
  refId: string | null;
  nombre: string;
  unidadCents: number;
  cantidad: number;
}

export interface TicketParaVale {
  modo: 'cita' | 'venta';
  citas: CitaDelTicket[];
  lineas: LineaDelTicket[];
  /** De quien es la venta suelta. En las citas lo dice cada cita. */
  clienteId: string | null;
  /** Lo que se ha descontado a mano, en centimos. */
  descuentoCents: number;
  usarBono: boolean;
  /** Otro vale ya quita dinero en este cobro. */
  conOtro: boolean;
}

export type UsoVale =
  /** `citaId`: en el cobro de que cita va. `dudoso`: no casa con el servicio, lo decide quien cobra. */
  | { como: 'descuenta'; cents: number; citaId: string | null; nota: string | null; dudoso: boolean }
  /** Venta suelta sin ese servicio: al usarlo entra en el ticket y sale por el vale. */
  | { como: 'anade' }
  /** No quita dinero: se da con el cobro. */
  | { como: 'entrega'; nota: string | null }
  | { como: 'no'; por: string };

const euros = (cents: number) => formatEUR(cents, { decimales: 'auto' });
const no = (por: string): UsoVale => ({ como: 'no', por });

const totalLineas = (t: TicketParaVale) => t.lineas.reduce((s, l) => s + l.unidadCents * l.cantidad, 0);
/** Lo que queda por pagar de una cita: la senal ya esta cobrada. */
const quedaDe = (c: CitaDelTicket) => Math.max(0, c.precioCents + c.addonsCents - c.senalCents);
const totalTicket = (t: TicketParaVale) => totalLineas(t) + t.citas.reduce((s, c) => s + quedaDe(c), 0);

/** Lo que queda de un trozo del ticket con su parte del descuento a mano ya quitada. */
const conDescuento = (cents: number, t: TicketParaVale) =>
  cents - repartirDescuento(t.descuentoCents, [cents, Math.max(0, totalTicket(t) - cents)])[0];

/** Lo que se puede quitar en el cobro de esa cita, que lleva tambien las lineas sueltas. Sin cita, una venta. */
const cabeEn = (c: CitaDelTicket | null, t: TicketParaVale) => conDescuento((c ? quedaDe(c) : 0) + totalLineas(t), t);

export function usoDelVale(v: ValeConDueno, t: TicketParaVale): UsoVale {
  const suyas = t.citas.filter((c) => c.clienteId !== null && c.clienteId === v.cliente_id);
  if (t.modo === 'cita' && suyas.length === 0) {
    return no(t.citas.every((c) => c.clienteId === null)
      ? voz('Esta cita no tiene clienta. Ponla en la cita para usar un vale.', 'Esta cita no tiene cliente. Ponlo en la cita para usar un vale.')
      : `Es de ${v.cliente ?? 'otra persona'}, y este cobro no.`);
  }
  if (t.modo === 'venta' && t.clienteId !== null && t.clienteId !== v.cliente_id) {
    return no(`Es de ${v.cliente ?? 'otra persona'}, y esta venta no.`);
  }

  if (v.valor_cents <= 0) {
    const enTicket = v.tipo === 'producto' && t.lineas.some((l) => l.tipo === 'producto' && l.refId === v.producto_id);
    return {
      como: 'entrega',
      nota: enTicket ? 'También está en el ticket: quítalo de ahí o se cobrará.'
        : v.tipo === 'servicio' ? 'Ese servicio no tiene precio en tu catálogo: descuéntalo a mano.'
          : null,
    };
  }

  if (t.usarBono) return no('El bono ya paga el servicio. Apaga el bono para usar el vale.');
  if (t.conOtro) return no('Solo entra un vale por cobro. Quita el otro para usar este.');

  // En que cobro va: con varias citas, en la suya donde mas quepa. Las lineas sueltas van con ella.
  const cita = [...suyas].sort((a, b) => cabeEn(b, t) - cabeEn(a, t))[0] ?? null;
  const sinSitio = () => no(t.descuentoCents > 0 ? 'Con el descuento que has puesto no queda nada que quitar.' : 'No queda nada por cobrar.');

  if (v.tipo === 'descuento') {
    const cents = Math.min(v.valor_cents, cabeEn(cita, t));
    if (cents <= 0) return sinSitio();
    return {
      como: 'descuenta', cents, citaId: cita?.id ?? null, dudoso: false,
      nota: cents < v.valor_cents ? `Es de ${euros(v.valor_cents)}. Aquí quita ${euros(cents)} y se gasta entero.` : null,
    };
  }

  // De servicio. Quita lo que vale ese servicio con su parte del descuento, nunca un producto ni otra cosa.
  const servicios = [
    ...suyas.map((c) => ({ servicioId: c.servicioId, nombre: c.nombre, queda: Math.max(0, c.precioCents - c.senalCents), senal: c.senalCents, cita: c as CitaDelTicket | null })),
    ...t.lineas.filter((l) => l.tipo === 'servicio').map((l) => ({ servicioId: l.refId, nombre: l.nombre, queda: l.unidadCents, senal: 0, cita })),
  ].sort((a, b) => b.queda - a.queda);
  const suyo = servicios.find((s) => s.servicioId !== null && s.servicioId === v.servicio_id);
  if (!suyo && servicios.length === 0) return { como: 'anade' };

  const elegido = suyo ?? servicios[0];
  if (elegido.queda <= 0) return no(elegido.senal > 0 ? 'La señal ya ha pagado ese servicio.' : 'No queda nada por cobrar.');
  const cents = Math.min(v.valor_cents, conDescuento(elegido.queda, t), cabeEn(elegido.cita, t));
  if (cents <= 0) return sinSitio();
  return {
    como: 'descuenta', cents, citaId: elegido.cita?.id ?? null, dudoso: !suyo,
    nota: !suyo ? `Es de otro servicio, no de ${elegido.nombre}.`
      : elegido.senal > 0 && cents < v.valor_cents ? `La señal de ${euros(elegido.senal)} ya está pagada: quita los ${euros(cents)} que faltan.`
        : cents < Math.min(v.valor_cents, elegido.queda) ? `Con el descuento que has puesto quita ${euros(cents)}, y se gasta entero.`
          : null,
  };
}

/** El codigo como lo lee el servidor: sin espacios, guiones ni minusculas. */
export function limpiarCodigo(texto: string): string {
  return texto.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

const FRASES: Record<string, string> = {
  vale_no_encontrado: 'Ese vale ya no existe.',
  vale_no_valido: 'Ese vale ya está usado o ha caducado. Quítalo para cobrar.',
  vale_de_otra_persona: 'Ese vale es de otra persona. Quítalo para cobrar.',
  vale_usado: 'Ese vale ya está usado.',
  vale_caducado: 'Ese vale ha caducado.',
  vale_anulado: 'Ese vale se anuló.',
  vale_cobro: 'El cobro se ha anulado mientras tanto. El vale sigue sin usar.',
  total_invalido: 'Una venta sin cita tiene que cobrar algo.',
};

/** Lo que lanza un cobro con vale, en una frase. Null si no es cosa del vale. */
export function fraseDeVale(error: unknown): string | null {
  const texto = String((error as { message?: unknown } | null)?.message ?? error ?? '');
  const codigo = Object.keys(FRASES).find((c) => texto.includes(c));
  return codigo ? FRASES[codigo] : null;
}

/** Lo que contesta club_dar_vale cuando no lo da. */
export function porQueNoSeDa(codigo: string): string {
  if (codigo === 'vale') return FRASES.vale_no_encontrado;
  return FRASES[`vale_${codigo}`] ?? 'No se ha podido entregar. Prueba otra vez.';
}
