// La red con gente dentro, para ensenarla en la demo. Personas y telefonos inventados: por eso en la demo
// los botones de llamar, WhatsApp y pagar no abren nada (ver app/(tabs)/red.web.tsx).
import type { PanelBarberia, PanelBarbero } from './red.ts';

const DIA = 86_400_000;
const hace = (dias: number) => new Date(Date.now() - dias * DIA).toISOString();
const fecha = (dias: number) => hace(dias).slice(0, 10);

const CONDICIONES = {
  nombre: 'Barbería de ejemplo', cuota_cents: 2900, cuota_desde_cliente: 3, prueba_cents: 4900,
  normas: 'Llegar a la hora o avisar.\nHerramienta desinfectada antes de cada corte.\nCon menores, siempre un adulto en casa.',
};
const SIN = { pedido_en: hace(60), prueba_pedida_en: null, sello_en: null, retirado_en: null, motivo: null, valoracion: null, resenas: 0, clientes: 0, fallidas: 0 };
const GRATIS = { estado: 'gratis' as const, empieza: null, paga_desde: null, corta_el: null };

export function ejemploBarberia(): PanelBarberia {
  return {
    papel: 'barberia',
    red: { ...CONDICIONES, admite: true, enlace_pago: 'https://ejemplo.invalid/cuota', max_barberos: 30, propia: false, propia_falta: [], pagan: 2, pagan_cents: 5800 },
    barberos: [
      { ...SIN, id: 'e1', nombre: 'Iker', persona: 'Iker', telefono: '600000011', correo: 'iker@ejemplo.invalid', slug: null, estado: 'pedido', visible: true, pedido_en: hace(1), falta: ['portal', 'domicilio', 'zona'], sale: false, cuota: GRATIS },
      { ...SIN, id: 'e2', nombre: 'Samu Fades', persona: 'Samuel', telefono: '600000012', correo: 'samu@ejemplo.invalid', slug: 'demo', estado: 'formacion', visible: true, pedido_en: hace(20), prueba_pedida_en: hace(2), falta: [], sale: false, cuota: GRATIS },
      { ...SIN, id: 'e3', nombre: 'Dani a domicilio', persona: 'Daniel', telefono: '600000013', correo: 'dani@ejemplo.invalid', slug: 'demo', estado: 'con_sello', visible: true, sello_en: hace(48), falta: [], sale: true, clientes: 14, fallidas: 1, valoracion: 4.9, resenas: 11, cuota: { estado: 'paga', empieza: fecha(35), paga_desde: fecha(33), corta_el: null } },
      { ...SIN, id: 'e4', nombre: 'Nico Barber', persona: 'Nicolás', telefono: '600000014', correo: 'nico@ejemplo.invalid', slug: 'demo', estado: 'con_sello', visible: true, sello_en: hace(41), falta: [], sale: true, clientes: 9, fallidas: 0, valoracion: 4.7, resenas: 6, cuota: { estado: 'paga', empieza: fecha(28), paga_desde: fecha(27), corta_el: null } },
      { ...SIN, id: 'e5', nombre: 'Yassin', persona: 'Yassin', telefono: '600000015', correo: 'yassin@ejemplo.invalid', slug: 'demo', estado: 'con_sello', visible: true, sello_en: hace(16), falta: [], sale: true, clientes: 3, fallidas: 0, valoracion: 5, resenas: 2, cuota: { estado: 'toca', empieza: fecha(1), paga_desde: null, corta_el: null } },
      { ...SIN, id: 'e6', nombre: 'Leo Cortes', persona: 'Leo', telefono: '600000016', correo: 'leo@ejemplo.invalid', slug: 'demo', estado: 'con_sello', visible: true, sello_en: hace(5), falta: ['horario'], sale: false, clientes: 0, cuota: GRATIS },
    ],
    avisos: [
      { id: 'a1', cp: '28041', telefono: '600000021', desde: hace(3), avisado: false },
      { id: 'a2', cp: '28041', telefono: '600000022', desde: hace(6), avisado: false },
      { id: 'a3', cp: '28053', telefono: '600000023', desde: hace(9), avisado: false },
    ],
  };
}

export function ejemploBarbero(): PanelBarbero {
  const cita = (dias: number, hora: number, cliente: string, cp: string, estado: string, de_la_red = true) => {
    const d = new Date(Date.now() - dias * DIA);
    d.setHours(hora, 0, 0, 0);
    return { cita: `${cliente}-${dias}`, inicio: d.toISOString(), estado, cliente, de_la_red, cp };
  };
  return {
    papel: 'barbero', estado: 'con_sello', visible: true, motivo: null, prueba_pedida_en: null, sello_en: hace(16), falta: [], sale: true,
    red: { ...CONDICIONES, telefono: '600000010', enlace_pago: 'https://ejemplo.invalid/cuota' },
    cuota: { estado: 'toca', empieza: fecha(1), paga_desde: null, corta_el: null, clientes: 3 },
    reservas: [
      cita(-1, 18, 'Hugo', '28021', 'confirmada'),
      cita(1, 19, 'Marcos', '28021', 'completada'),
      cita(4, 17, 'Adrián', '28041', 'completada'),
      cita(6, 12, 'Pablo', '28021', 'completada', false),
      cita(9, 20, 'Rubén', '28021', 'completada'),
    ],
  };
}
