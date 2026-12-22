// Lo que el compositor le pide a la base de datos para crear citas y bloqueos.
import { supabase } from '@/lib/supabase';
import { CITA_STATUS, CITA_STATUS_ACTIVOS } from '@/lib/constants';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { duracionRealAprendida, type CitaHistorial, type DuracionAprendida } from '@/lib/retrasos';
import { comprobarColocacion } from './operacionesCita';
import { recurrenciaJson, rangosDeBloqueo, citasBajoBloqueo, type PlanBloqueo } from './bloqueos';
import { clientasRecientes, serviciosHabituales } from './buscadorCita';
import { avisoDeCierre, chequearCandidata, type Marcas } from './reglasCita';
import type { ModoSolapamiento } from './solapamiento';
import { voz } from '../negocio/voz';
import { local } from '../negocio/local';

const anotar = (e: unknown) => reportarError(e, { origen: 'app', tipo: 'operativo' });

export async function cargarRecientes(negocioId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('citas')
    .select('cliente_id')
    .eq('negocio_id', negocioId)
    .not('cliente_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(40);
  if (error) {
    anotar(error);
    return [];
  }
  return clientasRecientes((data ?? []).map((c) => c.cliente_id));
}

export interface DetalleClienta {
  alergias?: string | null;
  consiente_ia?: boolean | null;
  bloqueado?: boolean | null;
  bloqueo_motivo?: string | null;
  noshows_count?: number | null;
  profesional_habitual_id?: string | null;
  habituales: string[];
}

/** La agenda no trae consentimiento, bloqueo ni habitual de cada clienta: se piden al elegirla. */
export async function cargarDetalleClienta(negocioId: string, clienteId: string): Promise<DetalleClienta> {
  const [ficha, citas] = await Promise.all([
    supabase
      .from('clientes')
      .select('alergias, consiente_ia, bloqueado, bloqueo_motivo, noshows_count, profesional_habitual_id')
      .eq('id', clienteId)
      .maybeSingle(),
    supabase
      .from('citas')
      .select('servicio_id')
      .eq('negocio_id', negocioId)
      .eq('cliente_id', clienteId)
      .in('estado', [CITA_STATUS.COMPLETADA, CITA_STATUS.CONFIRMADA])
      .order('inicio', { ascending: false })
      .limit(50),
  ]);
  if (ficha.error) anotar(ficha.error);
  if (citas.error) anotar(citas.error);
  return { ...(ficha.data ?? {}), habituales: serviciosHabituales(citas.data ?? []) };
}

/** Sin prueba negativa registrada hay que proponerla antes de un color. */
export async function tienePruebaNegativa(negocioId: string, clienteId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('pruebas_alergia')
    .select('resultado')
    .eq('negocio_id', negocioId)
    .eq('cliente_id', clienteId)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) {
    anotar(error);
    return true;
  }
  return data?.[0]?.resultado === 'negativa';
}

export async function cargarDuracionAprendida(
  negocioId: string,
  clienteId: string,
  servicioId: string,
  catalogoMin: number,
): Promise<DuracionAprendida | null> {
  const { data, error } = await supabase
    .from('citas')
    .select('inicio, fin, estado, servicio_id')
    .eq('negocio_id', negocioId)
    .eq('cliente_id', clienteId)
    .eq('servicio_id', servicioId)
    .in('estado', [CITA_STATUS.COMPLETADA, CITA_STATUS.CONFIRMADA])
    .order('inicio', { ascending: false })
    .limit(20);
  if (error) {
    anotar(error);
    return null;
  }
  return duracionRealAprendida((data ?? []) as CitaHistorial[], servicioId, catalogoMin || 30);
}

export async function crearClienta(negocioId: string, nombre: string, telefono: string): Promise<any> {
  const { data, error } = await supabase
    .from('clientes')
    .insert({ negocio_id: negocioId, nombre: nombre.trim(), telefono: telefono.trim() || null })
    .select('id, nombre, telefono, alergias, fecha_nacimiento, etiquetas')
    .single();
  if (error) throw error;
  return data;
}

export async function crearServicioPuntual(
  negocioId: string,
  nombre: string,
  precio: number,
  duracion: number,
): Promise<any> {
  const { data, error } = await supabase
    .from('servicios')
    .insert({
      negocio_id: negocioId,
      nombre: nombre.trim(),
      precio,
      duracion_activa_min: duracion,
      duracion_espera_min: 0,
      duracion_activa_extra_min: 0,
      min_antelacion_min: 0,
      activo: true,
      es_puntual: true,
    })
    .select('id, nombre, precio, duracion_activa_min, duracion_espera_min, duracion_activa_extra_min, min_antelacion_min')
    .single();
  if (error) throw error;
  return data;
}

/** La foto va al bucket privado solo el rato de analizarla: se borra al acabar. */
export async function sugerirPorFoto(
  negocioId: string,
  clienteId: string,
  fichero: File,
  catalogo: unknown[],
): Promise<{ servicioId: string | null; razon: string }> {
  const { data: sesion } = await supabase.auth.getSession();
  const ext = (fichero.name.split('.').pop() || 'jpg').toLowerCase();
  const ruta = `${negocioId}/${clienteId}/vision_temp_${Date.now()}.${ext}`;
  const subida = await supabase.storage.from('cliente-fotos').upload(ruta, fichero, { contentType: fichero.type });
  if (subida.error) throw new Error('No se pudo subir la imagen.');
  try {
    const { data: firmada } = await supabase.storage.from('cliente-fotos').createSignedUrl(ruta, 60);
    if (!firmada?.signedUrl) throw new Error('No se pudo preparar la imagen.');
    const res = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/chispa-vision-corte`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sesion?.session?.access_token}` },
      body: JSON.stringify({ imageUrl: firmada.signedUrl, catalogo }),
    });
    if (!res.ok) throw new Error('No se pudo analizar la foto.');
    const r = await res.json();
    if (r.error) throw new Error(r.error);
    return { servicioId: r.servicio_ids?.[0] ?? null, razon: r.razonamiento ?? '' };
  } finally {
    const { error } = await supabase.storage.from('cliente-fotos').remove([ruta]);
    if (error) anotar(error);
  }
}

// --- Guardar citas ---------------------------------------------------------------

export interface LineaCita {
  profesionalId: string;
  servicioId: string;
  marcas: Marcas;
  addons: string[];
  nombreProf: string;
}

export interface EntradaCrear {
  negocioId: string;
  userId: string | null;
  clienteId: string | null;
  nota: string;
  lineas: LineaCita[];
  modo: ModoSolapamiento;
  /** Importe de señal a pedir, en euros. Solo en reserva simple con clienta. */
  senalEuros?: number | null;
  repetir?: { cadaSemanas: number; veces: number } | null;
  alergia48h?: boolean;
  listaEsperaId?: string | null;
  /** Segunda pasada, con los avisos ya leidos y aceptados. */
  forzar?: boolean;
  /**
   * Cita a domicilio. La ida va antes del primer servicio y la vuelta despues del ultimo; la
   * tarifa, en la primera cita, para que el cobro la sume una vez.
   */
  domicilio?: DomicilioNuevo | null;
}

export interface DomicilioNuevo {
  direccion: string;
  antesMin: number;
  despuesMin: number;
  tarifa: number;
}

/** Las columnas de domicilio de la cita `i` de `n` (una reserva puede ser una cadena). */
export function columnasDomicilio(d: DomicilioNuevo | null | undefined, i: number, n: number): Record<string, unknown> {
  if (!d) return {};
  return {
    domicilio: true,
    domicilio_direccion: d.direccion.trim() || null,
    traslado_antes_min: i === 0 ? d.antesMin : 0,
    traslado_despues_min: i === n - 1 ? d.despuesMin : 0,
    domicilio_tarifa: i === 0 && d.tarifa > 0 ? d.tarifa : null,
  };
}

export interface ResultadoCrear {
  /** Lo que el salon no permite: no se ha guardado nada. */
  rechazos: string[];
  /** Lo que una persona tiene que aceptar: no se ha guardado nada. */
  avisos: string[];
  creadas: any[] | null;
  /** La cita existe, pero algo de lo que la acompaña no. */
  advertencia?: string;
}

export async function crearCitas(e: EntradaCrear): Promise<ResultadoCrear> {
  const varias = e.lineas.length > 1;
  const grupoId = varias ? crypto.randomUUID() : null;
  const conSenal = !varias && !!e.clienteId && !!e.senalEuros;
  const esSerie = !!e.repetir && e.repetir.veces > 1 && !varias && !conSenal;

  const rechazos: string[] = [];
  const avisos: string[] = [];
  const forzadas = new Set<number>();

  const comprobaciones = await Promise.all(
    e.lineas.map((l, i) =>
      comprobarColocacion({
        negocioId: e.negocioId,
        marcas: l.marcas,
        profesionalId: l.profesionalId,
        nombreProf: l.nombreProf,
        modo: e.modo,
        horario: true,
        sufijo: varias ? ` (servicio ${i + 1})` : '',
        // El trayecto tambien tiene que caber: la ida antes del primero, la vuelta tras el ultimo.
        traslado: e.domicilio
          ? { antesMin: i === 0 ? e.domicilio.antesMin : 0, despuesMin: i === e.lineas.length - 1 ? e.domicilio.despuesMin : 0 }
          : null,
      }),
    ),
  );
  comprobaciones.forEach((r, i) => {
    rechazos.push(...r.rechazos);
    avisos.push(...r.avisos);
    if (r.solapa) forzadas.add(i);
  });

  // Los servicios de una misma cadena entre si: la BD no los mira porque comparten grupo.
  e.lineas.forEach((l, i) => {
    const previas = e.lineas.slice(0, i).map((p, j) => ({
      id: `previa-${j}`,
      profesional_id: p.profesionalId,
      inicio: p.marcas.inicio.toISOString(),
      fin: p.marcas.fin.toISOString(),
      fin_activa: p.marcas.finActiva.toISOString(),
      fin_espera: p.marcas.finEspera.toISOString(),
    }));
    const r = chequearCandidata(l.marcas, {
      nombreProf: l.nombreProf,
      modo: e.modo,
      sufijo: ` (servicio ${i + 1})`,
      profesionalId: l.profesionalId,
      bloqueos: [],
      citas: previas,
    });
    rechazos.push(...r.rechazos);
    avisos.push(...r.avisos);
    if (r.solapa) forzadas.add(i);
  });

  const unicos = (l: string[]) => [...new Set(l)];
  if (rechazos.length > 0) return { rechazos: unicos(rechazos), avisos: unicos(avisos), creadas: null };
  if (avisos.length > 0 && esSerie) {
    avisos.push('Es una cita que se repite: las repeticiones que choquen se omitirán y te diremos cuáles.');
  }
  if (avisos.length > 0 && !e.forzar) return { rechazos: [], avisos: unicos(avisos), creadas: null };

  const filas = e.lineas.map((l, i) => ({
    negocio_id: e.negocioId,
    profesional_id: l.profesionalId,
    servicio_id: l.servicioId,
    cliente_id: e.clienteId,
    inicio: l.marcas.inicio.toISOString(),
    fin: l.marcas.fin.toISOString(),
    fin_activa: l.marcas.finActiva.toISOString(),
    fin_espera: l.marcas.finEspera.toISOString(),
    // Las citas nacen pendientes: apuntarla no es tenerla confirmada por la clienta.
    estado: CITA_STATUS.PENDIENTE,
    canal: 'manual',
    creado_por: e.userId,
    notas: e.nota.trim() || null,
    solape_forzado: forzadas.has(i),
    ...(grupoId ? { grupo_id: grupoId, orden_en_grupo: i } : {}),
    ...(conSenal ? { deposito_requerido: true, deposito_importe: e.senalEuros, senal_enviada: false } : {}),
    ...columnasDomicilio(e.domicilio, i, e.lineas.length),
  }));

  let creadas: any[] = [];
  let advertencia: string | undefined;
  if (esSerie && e.repetir) {
    // La serie la monta el servidor en una transaccion y devuelve lo que omite.
    const { data, error } = await supabase.rpc('crear_serie_citas', {
      p_base: filas[0],
      p_intervalo_semanas: e.repetir.cadaSemanas,
      p_repeticiones: e.repetir.veces,
      p_addon_ids: e.lineas[0].addons,
    });
    const r = data as { ok?: boolean; error?: string; cita_ids?: string[]; creadas?: number; omitidas?: string[] } | null;
    if (error) throw error;
    if (!r?.ok) throw new Error(r?.error || 'No se pudo crear la serie.');
    const { data: nuevas, error: e2 } = await supabase.from('citas').select().in('id', r.cita_ids ?? []);
    if (e2) anotar(e2);
    creadas = nuevas ?? [];
    if (r.omitidas?.length) {
      advertencia = `Se han creado ${r.creadas} de ${e.repetir.veces} citas. Omitidas: ${r.omitidas.join(', ')}.`;
    }
    // La serie la arma el servidor sin saber de domicilios: se marcan despues, una a una, porque
    // el trayecto de una puede chocar aunque su hora no.
    if (e.domicilio && creadas.length > 0) {
      const sinMarcar: string[] = [];
      for (const c of creadas) {
        const { error: errDom } = await supabase.from('citas').update(columnasDomicilio(e.domicilio, 0, 1)).eq('id', c.id);
        if (errDom) {
          anotar(errDom);
          sinMarcar.push(new Date(c.inicio).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }));
        } else Object.assign(c, columnasDomicilio(e.domicilio, 0, 1));
      }
      if (sinMarcar.length > 0) {
        advertencia = [advertencia, local`En ${sinMarcar.join(', ')} no cabe el trayecto: esas citas se han quedado en el salón. Ábrelas y muévelas.`]
          .filter(Boolean).join(' ');
      }
    }
  } else {
    const { data, error } = await supabase.from('citas').insert(filas).select();
    if (error) {
      if (grupoId) {
        const { error: errLimpieza } = await supabase.from('citas').delete().eq('grupo_id', grupoId);
        if (errLimpieza) {
          anotar(errLimpieza);
          throw new Error(`${mensajeDeError(error, 'No se pudo crear la cita.')} Han quedado citas sueltas de ese grupo en la agenda: revísala.`);
        }
      }
      throw error;
    }
    creadas = data ?? [];
    for (let i = 0; i < creadas.length; i++) {
      const addons = e.lineas[i]?.addons ?? [];
      if (addons.length === 0) continue;
      const { error: errAddons } = await supabase
        .from('cita_addons')
        .insert(addons.map((a) => ({ cita_id: creadas[i].id, addon_id: a })));
      if (errAddons) {
        anotar(errAddons);
        advertencia = 'La cita se creó, pero sus extras no se guardaron. Ábrela y vuelve a añadirlos, o no se cobrarán.';
      }
    }
  }

  if (e.alergia48h && e.clienteId && creadas[0]) {
    const { error } = await supabase.rpc('agendar_prueba_alergia_48h', {
      p_cliente_id: e.clienteId,
      p_inicio_color: creadas[0].inicio,
      p_profesional_id: creadas[0].profesional_id || null,
    });
    if (error) {
      anotar(error);
      advertencia = 'La cita se creó, pero no se pudo agendar la prueba de alergia de 48 h. Ponla a mano.';
    }
  }

  if (e.listaEsperaId && creadas[0]) {
    const { error } = await supabase
      .from('lista_espera')
      .update({ estado: 'resuelta', cita_id: creadas[0].id })
      .eq('id', e.listaEsperaId);
    if (error) {
      anotar(error);
      advertencia = voz('La cita se creó, pero la clienta sigue en la lista de espera. Quítala a mano.', 'La cita se creó, pero el cliente sigue en la lista de espera. Quítalo a mano.');
    }
  }

  return { rechazos: [], avisos: [], creadas, advertencia };
}

// --- Bloqueos ---------------------------------------------------------------------

export interface CitaDebajo {
  id: string;
  inicio: string;
  fin: string;
  profesional_id?: string | null;
  cliente?: { nombre?: string | null } | null;
  servicio?: { nombre?: string | null } | null;
}

/** Citas vivas que quedarian debajo del bloqueo. */
export async function citasDebajoDelBloqueo(
  negocioId: string,
  plan: PlanBloqueo,
  profesionales: string[],
): Promise<CitaDebajo[]> {
  const rangos = rangosDeBloqueo(plan);
  if (rangos.length === 0) return [];
  const desde = rangos[0].inicio;
  const hasta = rangos[rangos.length - 1].fin;
  const { data, error } = await supabase
    .from('citas')
    .select('id, profesional_id, inicio, fin, cliente:clientes(nombre), servicio:servicios(nombre)')
    .eq('negocio_id', negocioId)
    .in('estado', CITA_STATUS_ACTIVOS)
    .in('profesional_id', profesionales)
    .gte('fin', desde)
    .lte('inicio', hasta);
  if (error) throw error;
  return citasBajoBloqueo((data ?? []) as unknown as CitaDebajo[], rangos, profesionales);
}

export async function crearBloqueos(
  negocioId: string,
  plan: PlanBloqueo,
  profesionales: string[],
  tipo: string,
  motivo: string,
): Promise<void> {
  const rangos = rangosDeBloqueo(plan);
  const grupo = profesionales.length > 1 ? crypto.randomUUID() : null;
  const comun = { negocio_id: negocioId, tipo, motivo: motivo.trim() || null, grupo_bloqueo_id: grupo };
  for (const profesional of profesionales) {
    if (plan.repeticion && rangos.length > 0) {
      // La primera lleva la regla; las demas cuelgan de ella, como lee Equipo.
      const { data: padre, error } = await supabase
        .from('bloqueos_profesional')
        .insert({ ...comun, profesional_id: profesional, ...rangos[0], recurrencia: recurrenciaJson(plan.repeticion) })
        .select('id')
        .single();
      if (error) throw error;
      const hijas = rangos.slice(1).map((r) => ({
        ...comun,
        ...r,
        profesional_id: profesional,
        recurrencia_padre_id: padre.id,
      }));
      if (hijas.length > 0) {
        const { error: e2 } = await supabase.from('bloqueos_profesional').insert(hijas);
        if (e2) throw e2;
      }
    } else {
      const { error } = await supabase
        .from('bloqueos_profesional')
        .insert(rangos.map((r) => ({ ...comun, ...r, profesional_id: profesional })));
      if (error) throw error;
    }
  }
}

/** Un dia suelto: de una serie solo se quita ese. La serie entera se gestiona en Equipo. */
export async function quitarBloqueo(id: string): Promise<void> {
  const { error } = await supabase.from('bloqueos_profesional').delete().eq('id', id);
  if (error) throw error;
}

export { avisoDeCierre };
