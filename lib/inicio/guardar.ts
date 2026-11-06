// Pasar el borrador a las tablas de verdad. Es el unico sitio de Inicio que escribe, y
// se puede ejecutar las veces que haga falta: al terminar, al pulsar «Seguir luego» y
// al reintentar tras un corte. Por eso cada tarea devuelve los ids que ha creado y se
// guardan en el borrador: la siguiente vuelta actualiza en vez de duplicar.

import { columnasDuracion } from './reposo';
import { encontrarPorNombre } from './lectura';
import type { Borrador, CitaBorrador, ClientaBorrador, PersonaBorrador, SalonBorrador, SemanaHorario, ServicioBorrador } from './tipos';

export type TareaId = 'salon' | 'servicios' | 'equipo' | 'horario' | 'clientas' | 'citas' | 'enlace';

export type EstadoTarea = 'esperando' | 'en_marcha' | 'hecha' | 'fallo';

export interface FilaServicio {
  dbId?: string;
  nombre: string;
  precio: number;
  categoria: string;
  duracion_activa_min: number;
  duracion_espera_min: number;
  duracion_activa_extra_min: number;
}

export interface CitaParaGuardar {
  cita: CitaBorrador;
  servicioId: string;
  profesionalId: string;
  clientaId: string | null;
  minutos: number;
}

// Lo minimo que necesita saber escribir quien guarda. La implementacion real habla con
// Supabase; la simulada, con memoria. Los tests usan una tercera.
export interface EscrituraInicio {
  guardarSalon(s: SalonBorrador): Promise<void>;
  guardarServicios(filas: FilaServicio[]): Promise<Record<string, string>>;
  guardarEquipo(personas: PersonaBorrador[]): Promise<Record<string, string>>;
  guardarHorario(semana: SemanaHorario, profesionalIds: string[]): Promise<void>;
  guardarClientas(clientas: ClientaBorrador[]): Promise<Record<string, string>>;
  guardarCitas(citas: CitaParaGuardar[]): Promise<{ creadas: Record<string, string>; descartadas: number }>;
  activarEnlace(s: SalonBorrador): Promise<{ slug: string }>;
}

export interface ResultadoPreparacion {
  borrador: Borrador;
  slug: string | null;
  citasDescartadas: number;
  fallo: { tarea: TareaId; error: unknown } | null;
}

// Lo que se ensena mientras se guarda. Sin nada que hacer, la tarea no aparece.
export function tareasDe(b: Borrador): TareaId[] {
  const out: TareaId[] = ['salon'];
  if (b.servicios.length) out.push('servicios');
  if (b.personas.length) out.push('equipo');
  if (b.horarioTocado || b.personas.some((p) => !p.dbId)) out.push('horario');
  if (b.clientas.length) out.push('clientas');
  if (b.citas.some((c) => c.elegida)) out.push('citas');
  out.push('enlace');
  return out;
}

const filaDe = (s: ServicioBorrador): FilaServicio => ({
  dbId: s.dbId,
  nombre: s.nombre.trim(),
  precio: s.precio ?? 0,
  categoria: s.categoria.trim() || 'General',
  ...columnasDuracion(s),
});

const conIds = <T extends { id: string; dbId?: string }>(items: T[], ids: Record<string, string>): T[] =>
  items.map((i) => (ids[i.id] ? { ...i, dbId: ids[i.id] } : i));

// Una cita solo se guarda si se sabe de que y con quien. Con una sola persona o un solo
// servicio no hay duda; con varios, lo no reconocido se queda fuera y se cuenta.
export function citasResolubles(b: Borrador): { listas: CitaParaGuardar[]; sinResolver: number } {
  const listas: CitaParaGuardar[] = [];
  let sinResolver = 0;
  for (const cita of b.citas) {
    if (!cita.elegida || cita.dbId) continue;
    const servicio = encontrarPorNombre(b.servicios, cita.servicio) ?? (b.servicios.length === 1 ? b.servicios[0] : null);
    const persona = encontrarPorNombre(b.personas, cita.profesional) ?? (b.personas.length === 1 ? b.personas[0] : null);
    if (!servicio?.dbId || !persona?.dbId) {
      sinResolver++;
      continue;
    }
    const clienta = b.clientas.find((c) => c.telefono && c.telefono === cita.telefono)
      ?? encontrarPorNombre(b.clientas, cita.clienta);
    listas.push({
      cita,
      servicioId: servicio.dbId,
      profesionalId: persona.dbId,
      clientaId: clienta?.dbId ?? null,
      minutos: servicio.minutos,
    });
  }
  return { listas, sinResolver };
}

export async function prepararSalon(
  inicial: Borrador,
  e: EscrituraInicio,
  avisar: (t: TareaId, estado: EstadoTarea) => void = () => {},
): Promise<ResultadoPreparacion> {
  let b = inicial;
  let slug: string | null = null;
  let citasDescartadas = 0;

  const correr = async (t: TareaId, trabajo: () => Promise<void>) => {
    avisar(t, 'en_marcha');
    await trabajo();
    avisar(t, 'hecha');
  };

  let enCurso: TareaId = 'salon';
  try {
    await correr('salon', () => e.guardarSalon(b.salon));

    if (b.servicios.length) {
      enCurso = 'servicios';
      await correr('servicios', async () => {
        const ids = await e.guardarServicios(b.servicios.map(filaDe));
        // La escritura contesta por nombre: es la unica clave que comparten las dos partes.
        b = { ...b, servicios: b.servicios.map((s) => (ids[s.nombre.trim()] ? { ...s, dbId: ids[s.nombre.trim()] } : s)) };
      });
    }

    if (b.personas.length) {
      enCurso = 'equipo';
      const nuevas = b.personas.some((p) => !p.dbId);
      await correr('equipo', async () => {
        b = { ...b, personas: conIds(b.personas, await e.guardarEquipo(b.personas)) };
      });
      // Una persona sin franjas no genera huecos: es el fallo que mas deja la agenda vacia.
      if (b.horarioTocado || nuevas) {
        enCurso = 'horario';
        await correr('horario', () => e.guardarHorario(b.horario, b.personas.map((p) => p.dbId as string)));
      }
    } else if (b.horarioTocado) {
      enCurso = 'horario';
      await correr('horario', () => e.guardarHorario(b.horario, []));
    }

    if (b.clientas.length) {
      enCurso = 'clientas';
      await correr('clientas', async () => {
        b = { ...b, clientas: conIds(b.clientas, await e.guardarClientas(b.clientas)) };
      });
    }

    const { listas, sinResolver } = citasResolubles(b);
    citasDescartadas = sinResolver;
    if (listas.length) {
      enCurso = 'citas';
      await correr('citas', async () => {
        const r = await e.guardarCitas(listas);
        citasDescartadas += r.descartadas;
        b = { ...b, citas: conIds(b.citas, r.creadas) };
      });
    }

    enCurso = 'enlace';
    await correr('enlace', async () => {
      slug = (await e.activarEnlace(b.salon)).slug;
    });
  } catch (error) {
    avisar(enCurso, 'fallo');
    return { borrador: b, slug, citasDescartadas, fallo: { tarea: enCurso, error } };
  }
  return { borrador: b, slug, citasDescartadas, fallo: null };
}
