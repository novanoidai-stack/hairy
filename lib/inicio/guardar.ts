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
  // Devuelve el id de cada servicio por su nombre, que es la clave de la tabla.
  guardarServicios(filas: FilaServicio[], quitados: string[]): Promise<Record<string, string>>;
  // Devuelve el id de cada persona por su id local, y cuales son altas nuevas.
  guardarEquipo(personas: PersonaBorrador[], quitados: string[]): Promise<{ ids: Record<string, string>; nuevas: string[] }>;
  guardarHorario(semana: SemanaHorario, profesionales: { id: string; reemplazar: boolean }[]): Promise<void>;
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
  if (b.servicios.length || b.quitados.servicios.length) out.push('servicios');
  if (b.personas.length || b.quitados.personas.length) out.push('equipo');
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

// Lo que nunca debe llegar a una tabla, venga de donde venga: filas a medio escribir, una
// duracion a cero y dos servicios con el mismo nombre, que en un solo upsert rompen con
// «cannot affect row a second time». Se limpia aqui porque es la unica puerta de escritura.
export function limpiarBorrador(b: Borrador): Borrador {
  const vistos = new Set<string>();
  const servicios = b.servicios
    .filter((s) => s.nombre.trim())
    .filter((s) => {
      const k = s.nombre.trim();
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    })
    .map((s) => (s.minutos > 0 ? s : { ...s, minutos: 30 }));
  return {
    ...b,
    servicios,
    personas: b.personas.filter((p) => p.nombre.trim()),
    clientas: b.clientas.filter((c) => c.nombre.trim()),
  };
}

export async function prepararSalon(
  inicial: Borrador,
  e: EscrituraInicio,
  avisar: (t: TareaId, estado: EstadoTarea) => void = () => {},
): Promise<ResultadoPreparacion> {
  let b = limpiarBorrador(inicial);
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

    if (b.servicios.length || b.quitados.servicios.length) {
      enCurso = 'servicios';
      await correr('servicios', async () => {
        const ids = await e.guardarServicios(b.servicios.map(filaDe), b.quitados.servicios);
        // La escritura contesta por nombre: es la unica clave que comparten las dos partes.
        b = {
          ...b,
          servicios: b.servicios.map((s) => (ids[s.nombre.trim()] ? { ...s, dbId: ids[s.nombre.trim()] } : s)),
          quitados: { ...b.quitados, servicios: [] },
        };
      });
    }

    if (b.personas.length || b.quitados.personas.length) {
      enCurso = 'equipo';
      let hayNuevas = false;
      await correr('equipo', async () => {
        const r = await e.guardarEquipo(b.personas, b.quitados.personas);
        const nuevas = new Set(r.nuevas);
        hayNuevas = nuevas.size > 0;
        b = {
          ...b,
          personas: conIds(b.personas, r.ids).map((p) => (nuevas.has(p.id) ? { ...p, creadaAqui: true } : p)),
          quitados: { ...b.quitados, personas: [] },
        };
      });
      // Una persona sin franjas no genera huecos: es el fallo que mas deja la agenda vacia.
      if (b.horarioTocado || hayNuevas) {
        enCurso = 'horario';
        await correr('horario', () => e.guardarHorario(
          b.horario,
          b.personas.map((p) => ({ id: p.dbId as string, reemplazar: !!p.creadaAqui })),
        ));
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

    // Lo ya guardado sale del borrador: una vuelta mas no tiene por que repetirlo.
    b = {
      ...b,
      clientasGuardadas: b.clientasGuardadas + b.clientas.filter((c) => c.dbId).length,
      clientas: b.clientas.filter((c) => !c.dbId),
      citas: b.citas.filter((c) => !c.dbId),
    };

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
