// Inicio sin backend, para verlo en local con datos de mentira. Lo cargan solo las rutas
// con ?vista= en localhost (ver vistaPrevia.ts) y no escribe en ningun sitio.

import { borradorVacio } from './borrador';
import { aplicarSugerencia, sugerenciaDesde } from './salon';
import { interpretarLectura, personaNueva } from './lectura';
import { cartaDe } from './plantillas';
import type { CargaInicio, PuertoInicio } from './puerto';
import type { Borrador, LecturaDocumento, PersonaBorrador, SugerenciaSalon } from './tipos';
import type { VistaPrevia } from './vistaPrevia';

const espera = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

const SALONES = [
  { nombre: 'Salón Ana', direccion: 'Calle Mayor 12', ciudad: 'Madrid', telefono: '915 550 142', lat: 40.41, lng: -3.7 },
  { nombre: 'Salón Ana Belén', direccion: 'Avenida de la Paz 4', ciudad: 'Valencia' },
  { nombre: 'Ana Estilistas', direccion: 'Plaza del Sol 7', ciudad: 'Sevilla', telefono: '954 000 120' },
];

const CARTA_LEIDA = {
  resumen: 'Una carta de precios con 11 servicios.',
  avisos: [],
  servicios: [
    { nombre: 'Corte señora', precio: 24, duracion_min: 45, categoria: 'Corte' },
    { nombre: 'Corte caballero', precio: 14, duracion_min: 30, categoria: 'Corte' },
    { nombre: 'Lavar y marcar', precio: 16, duracion_min: 30, categoria: 'Peinado' },
    { nombre: 'Recogido novia', precio: 0, duracion_min: 90, categoria: 'Peinado' },
    { nombre: 'Tinte raíz', precio: 36, duracion_min: 90, categoria: 'Color' },
    { nombre: 'Mechas', precio: 72, duracion_min: 120, categoria: 'Color' },
    { nombre: 'Balayage', precio: 98, duracion_min: 150, categoria: 'Color' },
    { nombre: 'Matiz', precio: 18, duracion_min: 40, categoria: 'Color' },
    { nombre: 'Keratina', precio: 110, duracion_min: 120, categoria: 'Tratamientos' },
    { nombre: 'Olaplex', precio: 24, duracion_min: 30, categoria: 'Tratamientos' },
    { nombre: 'Corte niño', precio: 11, duracion_min: 25, categoria: 'Corte' },
  ],
  profesionales: [],
  clientes: [],
  citas: [],
};

function dentroDe(dias: number): string {
  const d = new Date(Date.now() + dias * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const AGENDA_LEIDA = () => ({
  resumen: 'Una página de agenda con citas de esta semana.',
  avisos: ['Dos teléfonos no se leían bien: revísalos.'],
  servicios: [],
  profesionales: [],
  clientes: [
    { nombre: 'Lucía Romero', telefono: '+34611222333' },
    { nombre: 'Marta Vidal', telefono: '+34622333444' },
    { nombre: 'Carmen Soto', telefono: '' },
    { nombre: 'Pilar Núñez', telefono: '+34633444555' },
    { nombre: 'Elena Ramos', telefono: '' },
  ],
  citas: [
    { cliente_nombre: 'Lucía Romero', cliente_telefono: '+34611222333', servicio_nombre: 'Tinte', profesional_nombre: '', fecha: dentroDe(1), hora_inicio: '10:00' },
    { cliente_nombre: 'Marta Vidal', cliente_telefono: '+34622333444', servicio_nombre: 'Corte', profesional_nombre: '', fecha: dentroDe(1), hora_inicio: '12:30' },
    { cliente_nombre: 'Carmen Soto', cliente_telefono: '', servicio_nombre: 'Masaje capilar', profesional_nombre: '', fecha: dentroDe(2), hora_inicio: '11:00' },
  ],
});

const hoyTexto = () => dentroDe(0);

function nombresEquipo(n: number): PersonaBorrador[] {
  const lista = ['Ana', 'Marta', 'Lucía', 'Carmen', 'Pablo', 'Elena', 'Sara', 'Nuria', 'Javier', 'Irene', 'Laura', 'David', 'Rocío', 'Tomás', 'Inés'];
  return lista.slice(0, n).map((x, i) => personaNueva(x, i === 0));
}

export function cargaSimulada(vista: VistaPrevia): CargaInicio & { ver: boolean } {
  const base = borradorVacio();
  const salon = { ...base.salon, nombre: 'Salón Ana', telefono: '+34600111222' };
  const b: Borrador = { ...base, salon };
  const carga = (borrador: Borrador, vuelve = false, ver = true) => ({
    negocioId: `simulado_${vista}`,
    nombrePila: 'Ana',
    borrador,
    vuelve,
    privacidadPendiente: !vuelve,
    ver,
  });

  if (vista === 'quince') {
    return carga({ ...b, paso: 'equipo', equipoModo: 'varios', personas: nombresEquipo(15) }, true);
  }
  if (vista === 'volver') {
    const lleno = aplicarSugerencia(salon, sugerenciaDesde(SALONES[0]) as SugerenciaSalon);
    return carga({
      ...b, salon: lleno, paso: 'horario', equipoModo: 'varios',
      personas: nombresEquipo(3), servicios: cartaDe('peluqueria'), origenServicios: 'plantilla',
    }, true);
  }
  // Estos tres no pueden verlo: la pantalla les deja pasar directamente a la agenda.
  if (vista === 'empleado' || vista === 'configurado' || vista === 'demo') return carga(b, false, false);
  return carga(b);
}

export function crearPuertoSimulado(vista: VistaPrevia): PuertoInicio {
  let fallosPendientes = vista === 'sin-conexion' ? 1 : 0;

  return {
    modo: 'simulado',

    async buscarSalon(texto: string) {
      await espera(180);
      if (vista === 'sin-conexion') return [];
      const t = texto.toLowerCase();
      return SALONES
        .filter((s) => s.nombre.toLowerCase().includes(t.slice(0, 6)))
        .map((s) => sugerenciaDesde(s) as SugerenciaSalon);
    },

    async leerDocumento(_archivo: File, intencion?: 'carta' | 'clientas'): Promise<LecturaDocumento> {
      await espera(1800);
      if (vista === 'sin-conexion') {
        return { estado: 'sin_conexion', mensaje: 'Sin conexión no puedo leerlo. Usa una plantilla o sigue y súbelo luego.', resumen: '', avisos: [], servicios: [], personas: [], clientas: [], citas: [] };
      }
      if (vista === 'ilegible') return interpretarLectura({ resumen: 'No se distingue el texto.' }, hoyTexto());
      return interpretarLectura(intencion === 'clientas' ? AGENDA_LEIDA() : CARTA_LEIDA, hoyTexto());
    },

    async afinarReposos(servicios) {
      await espera(1400);
      const matiz = servicios.find((s) => /olaplex/i.test(s.nombre));
      return matiz ? [{ id: matiz.id, duracion_activa_min: 10, duracion_espera_min: 15, confianza: 'alta' }] : [];
    },

    async guardarProgreso() { /* Nada que guardar: el borrador ya esta en este navegador. */ },
    async terminar() { await espera(120); },
    async marcarEnlaceCompartido() { /* Solo en memoria de la pantalla. */ },
    async cerrarLista() { /* Solo en memoria de la pantalla. */ },

    async guardarSalon() {
      await espera(320);
      if (fallosPendientes > 0) {
        fallosPendientes--;
        throw new TypeError('Failed to fetch');
      }
    },
    async guardarServicios(filas) {
      await espera(420);
      return Object.fromEntries(filas.map((f, i) => [f.nombre, `sim-srv-${i}`]));
    },
    async guardarEquipo(personas) {
      await espera(320);
      return {
        ids: Object.fromEntries(personas.map((p, i) => [p.id, p.dbId ?? `sim-per-${i}`])),
        nuevas: personas.filter((p) => !p.dbId).map((p) => p.id),
      };
    },
    async guardarHorario() { await espera(300); },
    async guardarClientas(clientas) {
      await espera(420);
      return Object.fromEntries(clientas.map((c, i) => [c.id, `sim-cli-${i}`]));
    },
    async guardarCitas(citas) {
      await espera(300);
      return { creadas: Object.fromEntries(citas.map((c, i) => [c.cita.id, `sim-cit-${i}`])), descartadas: 0 };
    },
    async activarEnlace() {
      await espera(320);
      return { slug: 'salon-ana' };
    },
  };
}
