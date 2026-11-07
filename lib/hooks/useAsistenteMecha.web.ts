// La conversacion de "Busca o pide algo". Sale de aqui todo lo que antes vivia en el panel de chat,
// sin la presentacion: turnos, confirmaciones, deshacer y los limites de la demo.
//
// El contrato de seguridad no cambia. Ni el asistente ni las ordenes locales escriben: proponen una
// accion, y solo se aplica cuando alguien pulsa un boton que dice exactamente que va a pasar.
//
// La conversacion dura lo que dura la sesion, tambien al cambiar de pantalla: el componente vive en la
// raiz. No se guarda en BD: antes se escribia cada turno en chispa_memoria pero nadie lo leia jamas,
// y las fotos adjuntas acababan alli en base64. Los hechos a largo plazo siguen en el servidor
// (guardar_recuerdo / buscar_recuerdos), que es donde tienen utilidad.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { reportarError } from '@/lib/reportarError';
import { mensajeDeError } from '@/lib/errores';
import { ejecutarAccion, deshacerAccion, type AccionPropuesta } from '@/lib/agendaOps';
import { normalizarRespuesta, CHISPA_ORGANIZAR_EVENT, CHISPA_ORGANIZAR_FLAG, type Bloque } from '@/lib/chispaBloques';
import { estructurarBloques } from '@/lib/chispaEstructura';
import { CITA_STATUS_BLOQUEAN_SOLAPE, HORARIO_APERTURA, HORARIO_CIERRE } from '@/lib/constants';
import { pisaOtraCitaAlSoltar } from '@/lib/agenda/solapeAlSoltar';
import { mejorAlternativaSlot } from '@/lib/retrasos';
import { mismoTelefono, telefonoParaGuardar } from '@/lib/clientes/telefono';
import { sinMarca } from '@/lib/buscador/etiquetas';
import { diaClave } from '@/lib/buscador/fechaHora';
import { fechaCorta, type CitaBusqueda, type ClienteBusqueda, type ProfesionalBusqueda } from '@/lib/buscador/indice';
import {
  interpretarOrden, pideOrganizarAgenda, proponerBloqueo, proponerMovimiento, resolverBloquear, resolverMover,
  type ContextoOrden, type Orden, type Resolucion,
} from '@/lib/buscador/ordenes';
import type { AccionEstado } from '@/components/chispa/BloqueRenderer.web';

const DEMO_LIMITE = 15;
const DEMO_CLAVE = 'mecha-chispa-demo-msgs';
const VENTANA_DESHACER_MS = 10000;
// El servidor corta en 100 mensajes. Con treinta sobra para seguir el hilo y cada pregunta cuesta menos.
const MAX_HISTORIAL = 30;

export interface Turno {
  id: string;
  pregunta: string;
  imagen?: string | null;
  pensando: boolean;
  bloques: Bloque[];
  accionEstado: AccionEstado | null;
  // Mover o bloquear a todo el equipo son varias escrituras con una sola confirmacion.
  lote?: AccionPropuesta[];
  resultado?: string;
  deshacer?: { ids: string[]; etiqueta: string };
  deshaciendo?: boolean;
}

export interface OpcionesAsistente {
  perfilId: string;
  negocioId: string;
  asistenteActivo: boolean;
  alcance: 'all' | 'self' | 'none';
  miProfesionalId: string | null;
  clientes: ClienteBusqueda[];
  citas: CitaBusqueda[];
  profesionales: ProfesionalBusqueda[];
  puedeActivarAsistente: boolean;
  onAgendaChanged: () => void;
}

export function organizadorDisponible(): boolean {
  return typeof window !== 'undefined' && !!(window as unknown as Record<string, boolean>)[CHISPA_ORGANIZAR_FLAG];
}

function vibrar() {
  try { navigator.vibrate?.(40); } catch { /* no todos los navegadores lo tienen */ }
}

const enlaceCita = (id: string, inicio?: string): Bloque => ({
  tipo: 'enlace', label: 'Abrir la cita',
  ruta: `/(tabs)?cita=${id}${inicio ? `&fecha=${diaClave(new Date(inicio))}` : ''}`,
});
const enlaceFicha = (id: string): Bloque => ({ tipo: 'enlace', label: 'Abrir su ficha', ruta: `/(tabs)/clientes?clienteId=${id}` });

// El historial va en texto neutro: si se manda con la sintaxis de los bloques, el modelo la imita.
function textoDeBloques(bloques: Bloque[]): string {
  return bloques.map((b) => {
    if (b.tipo === 'texto') return b.texto;
    if (b.tipo === 'enlace') return `(sugeri un acceso a ${b.label})`;
    if (b.tipo === 'accion') return `(propuse una accion: ${(b.accion as { resumen?: string }).resumen ?? ''})`;
    if ('titulo' in b && b.titulo) return `(mostre ${b.titulo})`;
    return '';
  }).filter(Boolean).join('\n');
}

function historial(turnos: Turno[]): { role: 'user' | 'assistant'; content: unknown }[] {
  const mensajes: { role: 'user' | 'assistant'; content: unknown }[] = [];
  turnos.forEach((t, i) => {
    const ultimo = i === turnos.length - 1;
    // Hay turnos sin pregunta: lo que sigue a elegir una opcion o rellenar un formulario.
    if (t.pregunta || t.imagen) {
      // La foto se manda solo con la pregunta que la lleva: repetirla en cada turno es pagarla otra vez.
      mensajes.push({
        role: 'user',
        content: t.imagen && ultimo
          ? [{ type: 'text', text: t.pregunta || 'Imagen adjunta' }, { type: 'image_url', image_url: { url: t.imagen } }]
          : (t.pregunta || 'Imagen adjunta'),
      });
    }
    const respuesta = textoDeBloques(t.bloques);
    if (!ultimo && respuesta) mensajes.push({ role: 'assistant', content: respuesta });
  });
  return mensajes.slice(-MAX_HISTORIAL);
}

// Un error dice que hacer. La edge responde 402 con un codigo que invoke esconde en error.context.
async function mensajeDeFallo(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response })?.context;
  if (ctx && typeof ctx.clone === 'function') {
    const cuerpo = await ctx.clone().json().catch(() => null) as { codigo?: string; error?: string } | null;
    if (cuerpo?.codigo === 'addon_ia_insuficiente') return 'Tu plan no incluye el asistente. Puedes añadirlo en Ajustes, en Plan.';
    if (cuerpo?.codigo === 'suscripcion_inactiva') return 'La suscripción del salón no está activa. Revísala en Ajustes, en Plan.';
    if (ctx.status === 429) return 'Has llegado al límite de preguntas de esta hora. Prueba dentro de un rato.';
  }
  return 'No he podido contestar. Comprueba la conexión y vuelve a preguntar.';
}

// Lo que llega de ejecutarAccion es el mensaje crudo de Postgres. Si alguien ha cogido el hueco entre
// proponer y confirmar, la restriccion de la BD lo rechaza: eso hay que decirlo en cristiano.
function falloAlAplicar(error: string): string {
  if (/citas_solape_profesional_excl|exclusion constraint/i.test(error)) return 'Ese hueco se acaba de ocupar. Prueba con otra hora.';
  return mensajeDeError({ message: error }, 'No se ha podido aplicar. Vuelve a intentarlo.');
}

export function useAsistenteMecha(o: OpcionesAsistente) {
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [respuestas, setRespuestas] = useState<Record<string, unknown>>({});
  const turnosRef = useRef<Turno[]>([]);
  turnosRef.current = turnos;
  const opciones = useRef(o);
  opciones.current = o;
  // Lo que hay que hacer cuando se contesta un formulario u opciones que no vienen del servidor.
  const seguir = useRef<Record<string, (payload: unknown) => void>>({});
  const temporizadores = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const demoCuenta = useRef(0);
  const secuencia = useRef(0);

  useEffect(() => {
    if (!IS_DEMO_MODE || typeof sessionStorage === 'undefined') return;
    demoCuenta.current = Number(sessionStorage.getItem(DEMO_CLAVE) || '0') || 0;
  }, []);

  useEffect(() => () => { Object.values(temporizadores.current).forEach(clearTimeout); }, []);

  const nuevoId = useCallback((prefijo = 't') => { secuencia.current += 1; return `${prefijo}-${Date.now()}-${secuencia.current}`; }, []);

  const cambiar = useCallback((id: string, f: (t: Turno) => Turno) => {
    setTurnos((prev) => prev.map((t) => (t.id === id ? f(t) : t)));
  }, []);

  const responderTexto = useCallback((id: string, texto: string, extra: Bloque[] = []) => {
    cambiar(id, (t) => ({ ...t, pensando: false, bloques: [{ tipo: 'texto', texto }, ...extra], accionEstado: null }));
  }, [cambiar]);

  const contexto = useCallback((): ContextoOrden => {
    const c = opciones.current;
    return {
      ahora: new Date(), negocioId: c.negocioId, clientes: c.clientes, citas: c.citas, profesionales: c.profesionales,
      alcance: c.alcance === 'all' ? 'all' : 'self', miProfesionalId: c.miProfesionalId,
    };
  }, []);

  // Comprueba contra la BD, igual que al soltar una cita arrastrada: lo que hay en memoria es una foto.
  const comprobarMovimiento = useCallback(async (id: string, r: Extract<Resolucion, { estado: 'mover' }>, orden: Extract<Orden, { tipo: 'mover' }>) => {
    const p = r.propuesta;
    const inicio = new Date(p.nuevo_inicio);
    const fin = new Date(p.nuevo_fin);
    const dia0 = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
    const dia1 = new Date(dia0.getTime() + 86400000);
    const [{ data: delDia, error }, { data: bloqueos }] = await Promise.all([
      supabase.from('citas').select('id, inicio, fin_activa, fin_espera, fin')
        .eq('profesional_id', r.profesionalId).in('estado', CITA_STATUS_BLOQUEAN_SOLAPE as string[])
        .neq('id', r.cita.id).gte('inicio', dia0.toISOString()).lt('inicio', dia1.toISOString()),
      supabase.from('bloqueos_profesional').select('id')
        .eq('profesional_id', r.profesionalId).lt('inicio', fin.toISOString()).gt('fin', inicio.toISOString()),
    ]);
    if (error) { responderTexto(id, 'No he podido comprobar si ese hueco está libre. Vuelve a intentarlo.'); return; }
    const filas = delDia ?? [];
    const finActiva = p.nuevo_fin_activa ? new Date(p.nuevo_fin_activa) : fin;
    const finEspera = p.nuevo_fin_espera ? new Date(p.nuevo_fin_espera) : finActiva;
    const pisa = pisaOtraCitaAlSoltar({ inicio, finActiva, finEspera, fin }, filas, r.profesionalId, r.cita.id);
    if (pisa) {
      // Igual que al arrastrar: no se fuerza. Se ofrece el hueco bueno mas cercano.
      const apertura = new Date(dia0); apertura.setHours(HORARIO_APERTURA.horas, HORARIO_APERTURA.minutos, 0, 0);
      const cierre = new Date(dia0); cierre.setHours(HORARIO_CIERRE.horas, HORARIO_CIERRE.minutos, 0, 0);
      const alternativa = mejorAlternativaSlot(
        { id: r.cita.id, inicio: p.nuevo_inicio, fin: p.nuevo_fin, fin_activa: p.nuevo_fin_activa, fin_espera: p.nuevo_fin_espera },
        inicio.getTime(),
        filas.map((f) => ({ id: f.id, inicio: f.inicio, fin: f.fin, fin_activa: f.fin_activa, fin_espera: f.fin_espera })),
        { aperturaMs: apertura.getTime(), cierreMs: cierre.getTime() },
      );
      const bloques: Bloque[] = [{ tipo: 'texto', texto: 'A esa hora ya hay otra cita.' }];
      const hora = alternativa ? new Date(alternativa) : null;
      if (hora && hora.getTime() > Date.now()) {
        const bid = nuevoId('local-alt');
        const etiqueta = hora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
        bloques.push({ tipo: 'opciones', id: bid, titulo: 'El hueco libre más cercano', opciones: [{ valor: 'si', label: `Mover a las ${etiqueta}` }] });
        seguir.current[bid] = () => {
          const nueva = proponerMovimiento({ ...orden, hora: { h: hora.getHours(), m: hora.getMinutes(), ambigua: false }, deltaMin: null }, r.cita, contexto());
          void pintar(id, nueva, orden);
        };
      }
      bloques.push(enlaceCita(r.cita.id, r.cita.inicio));
      cambiar(id, (t) => ({ ...t, pensando: false, bloques, accionEstado: null }));
      return;
    }
    const notas = [r.detalle, 'Si tienes los avisos activos, le llegará la nueva hora.'];
    if ((bloqueos ?? []).length > 0) notas.push('Ojo: esa persona tiene un bloqueo a esa hora.');
    cambiar(id, (t) => ({
      ...t,
      pensando: false,
      bloques: [{ tipo: 'texto', texto: notas.join(' ') }, { tipo: 'accion', accion: p as AccionPropuesta }],
      accionEstado: 'pendiente',
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cambiar, contexto, nuevoId, responderTexto]);

  const formularioBloqueo = useCallback((id: string, r: { fecha: Date | null; profesional: ProfesionalBusqueda | null; motivo: string | null }) => {
    const c = opciones.current;
    const bid = nuevoId('local-bloqueo');
    const hoy = r.fecha ?? new Date();
    const activos = c.profesionales.filter((p) => p.activo !== false);
    const mio = activos.find((p) => p.id === c.miProfesionalId);
    const opcionesPro = c.alcance === 'all' ? activos : (mio ? [mio] : []);
    const fecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    cambiar(id, (t) => ({
      ...t,
      pensando: false,
      accionEstado: null,
      bloques: [{
        tipo: 'formulario', id: bid, titulo: '', enviarLabel: 'Seguir',
        campos: [
          {
            key: 'profesional', label: 'Quién', tipo: 'select', requerido: true,
            valor: r.profesional?.id ?? mio?.id ?? opcionesPro[0]?.id ?? '',
            opciones: [
              ...opcionesPro.map((p) => ({ valor: p.id, label: p.nombre })),
              ...(opcionesPro.length > 1 ? [{ valor: '*', label: 'Todo el equipo' }] : []),
            ],
          },
          { key: 'fecha', label: 'Día', tipo: 'fecha', requerido: true, valor: fecha },
          { key: 'desde', label: 'Desde', tipo: 'hora', requerido: true, valor: '' },
          { key: 'hasta', label: 'Hasta', tipo: 'hora', requerido: true, valor: '' },
          { key: 'motivo', label: 'Motivo (opcional)', tipo: 'texto', valor: r.motivo ?? '' },
        ],
      }],
    }));
    const alEnviar = (payload: unknown) => {
      const v = payload as Record<string, string>;
      const [dh, dm] = String(v.desde).split(':').map(Number);
      const [hh, hm] = String(v.hasta).split(':').map(Number);
      const [a, m, d] = String(v.fecha).split('-').map(Number);
      const lista = v.profesional === '*' ? opcionesPro : opcionesPro.filter((p) => p.id === v.profesional);
      const orden: Extract<Orden, { tipo: 'bloquear' }> = {
        tipo: 'bloquear', desde: { h: dh, m: dm, ambigua: false }, hasta: { h: hh, m: hm, ambigua: false },
        duracionMin: null, fecha: new Date(a, m - 1, d), resto: '',
      };
      const resultado = proponerBloqueo(orden, lista, String(v.motivo || '').trim() || null, contexto());
      // Si no vale (franja pasada, horas al reves) el formulario sigue abierto para corregirlo.
      if (resultado.estado === 'mensaje') {
        setRespuestas((prev) => { const { [bid]: _quitada, ...resto } = prev; return resto; });
        seguir.current[bid] = alEnviar;
      }
      const nuevo = nuevoId();
      setTurnos((prev) => [...prev, { id: nuevo, pregunta: '', pensando: true, bloques: [], accionEstado: null }]);
      void pintar(nuevo, resultado, orden);
    };
    seguir.current[bid] = alEnviar;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cambiar, contexto, nuevoId]);

  // Convierte lo que ha salido de resolver una orden en lo que se ve en el turno.
  const pintar = useCallback(async (id: string, r: Resolucion, orden: Orden): Promise<void> => {
    const c = opciones.current;
    if (r.estado === 'mensaje') {
      const extra: Bloque[] = [];
      if (r.citaId) extra.push(enlaceCita(r.citaId, c.citas.find((x) => x.id === r.citaId)?.inicio));
      if (r.clienteId) extra.push(enlaceFicha(r.clienteId));
      responderTexto(id, r.texto, extra);
      return;
    }
    if (r.estado === 'elegir-cita' && orden.tipo === 'mover') {
      const bid = nuevoId('local-cita');
      const nombre = (x: CitaBusqueda) => c.clientes.find((k) => k.id === x.cliente_id)?.nombre ?? 'Sin clienta';
      cambiar(id, (t) => ({
        ...t, pensando: false, accionEstado: null,
        bloques: [{ tipo: 'opciones', id: bid, titulo: r.titulo, opciones: r.citas.map((x) => ({ valor: x.id, label: nombre(x), descripcion: fechaCorta(x.inicio) })) }],
      }));
      seguir.current[bid] = (payload) => {
        const cita = r.citas.find((x) => x.id === (payload as string[])[0]);
        if (!cita) return;
        const nuevo = nuevoId();
        setTurnos((prev) => [...prev, { id: nuevo, pregunta: '', pensando: true, bloques: [], accionEstado: null }]);
        void pintar(nuevo, proponerMovimiento(orden, cita, contexto()), orden);
      };
      return;
    }
    if (r.estado === 'elegir-profesional' && orden.tipo === 'bloquear') {
      const bid = nuevoId('local-pro');
      cambiar(id, (t) => ({
        ...t, pensando: false, accionEstado: null,
        bloques: [{
          tipo: 'opciones', id: bid, titulo: r.titulo,
          opciones: [...r.profesionales.map((p) => ({ valor: p.id, label: p.nombre })), { valor: '*', label: 'Todo el equipo' }],
        }],
      }));
      seguir.current[bid] = (payload) => {
        const valor = (payload as string[])[0];
        const lista = valor === '*' ? r.profesionales : r.profesionales.filter((p) => p.id === valor);
        const nuevo = nuevoId();
        setTurnos((prev) => [...prev, { id: nuevo, pregunta: '', pensando: true, bloques: [], accionEstado: null }]);
        void pintar(nuevo, proponerBloqueo(orden, lista, r.motivo, contexto()), orden);
      };
      return;
    }
    if (r.estado === 'faltan-horas') { formularioBloqueo(id, r); return; }
    if (r.estado === 'mover' && orden.tipo === 'mover') { await comprobarMovimiento(id, r, orden); return; }
    if (r.estado === 'bloquear') {
      const primera = r.propuestas[0];
      const varias = r.propuestas.length > 1;
      const accion = varias
        ? { ...primera, resumen: primera.resumen.replace(`a ${primera.profesional_nombre}`, `a ${r.propuestas.length} personas`) }
        : primera;
      const notas = [r.detalle, r.aviso].filter(Boolean).join(' ');
      cambiar(id, (t) => ({
        ...t,
        pensando: false,
        bloques: [...(notas ? [{ tipo: 'texto', texto: notas } as Bloque] : []), { tipo: 'accion', accion: { ...accion, solapa: false } as AccionPropuesta }],
        accionEstado: 'pendiente',
        lote: varias ? (r.propuestas as AccionPropuesta[]) : undefined,
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cambiar, comprobarMovimiento, contexto, formularioBloqueo, nuevoId, responderTexto]);

  // Enviar devuelve 'cerrar' cuando lo pedido se hace en otra parte y la ventana sobra.
  const enviar = useCallback(async (textoCrudo: string, extra?: { imagen?: string | null }): Promise<'cerrar' | void> => {
    const c = opciones.current;
    const texto = textoCrudo.trim();
    const imagen = extra?.imagen ?? null;
    if (!texto && !imagen) return;

    if (!imagen && pideOrganizarAgenda(texto) && organizadorDisponible()) {
      window.dispatchEvent(new CustomEvent(CHISPA_ORGANIZAR_EVENT));
      return 'cerrar';
    }

    // Una propuesta sin contestar se da por descartada al seguir hablando: "no, mejor a las 6".
    setTurnos((prev) => prev.map((t) => (t.accionEstado === 'pendiente' ? { ...t, accionEstado: 'cancelada' } : t)));

    const id = nuevoId();
    setTurnos((prev) => [...prev, { id, pregunta: texto, imagen, pensando: true, bloques: [], accionEstado: null }]);
    vibrar();

    if (!imagen) {
      const orden = interpretarOrden(texto, new Date());
      if (orden) {
        if (c.alcance === 'none') {
          responderTexto(id, 'Tu acceso no permite cambiar la agenda desde aquí. Pídeselo a quien gestiona el salón.');
          return;
        }
        const r = orden.tipo === 'bloquear' ? resolverBloquear(orden, contexto()) : resolverMover(orden, contexto());
        await pintar(id, r, orden);
        return;
      }
    }

    if (!c.asistenteActivo) {
      responderTexto(id, c.puedeActivarAsistente
        ? 'Para contestar frases así hace falta el asistente, y en este salón está apagado. Puedes activarlo en Ajustes.'
        : 'El asistente no está activado en este salón. Pídeselo a quien lo gestiona.',
      c.puedeActivarAsistente ? [{ tipo: 'enlace', ruta: '/(tabs)/configuracion?tab=asistente', label: 'Abrir Ajustes' }] : []);
      return;
    }

    // La demo es publica y cada pregunta cuesta dinero.
    if (IS_DEMO_MODE) {
      if (demoCuenta.current >= DEMO_LIMITE) {
        responderTexto(id, 'Has llegado al límite de preguntas de esta demo. En una cuenta real no hay este límite.');
        return;
      }
      demoCuenta.current += 1;
      try { sessionStorage.setItem(DEMO_CLAVE, String(demoCuenta.current)); } catch { /* no critico */ }
    }

    try {
      const pendientes = [...turnosRef.current.filter((t) => t.id !== id), { id, pregunta: texto, imagen, pensando: true, bloques: [], accionEstado: null } as Turno];
      const { data, error } = await supabase.functions.invoke('agenda-asistente', {
        // 'auto' deja clasificar al servidor; superficie 'chat' acota las escrituras.
        body: { mensajes: historial(pendientes), tarea: 'auto', superficie: 'chat' },
      });
      if (error || !data) {
        reportarError(error ?? 'asistente: sin respuesta de agenda-asistente', { tipo: 'ia' });
        responderTexto(id, await mensajeDeFallo(error));
        return;
      }
      const fallo = (data as { error?: string }).error;
      if (fallo) {
        reportarError(`asistente: ${fallo}`, { tipo: 'ia' });
        responderTexto(id, 'No he podido contestar a eso. Prueba a decirlo de otra forma.');
        return;
      }
      const bloques = estructurarBloques(normalizarRespuesta(data));
      cambiar(id, (t) => ({ ...t, pensando: false, bloques, accionEstado: bloques.some((b) => b.tipo === 'accion') ? 'pendiente' : null }));
    } catch (e) {
      reportarError(e, { tipo: 'ia' });
      responderTexto(id, 'No he podido contestar. Comprueba la conexión y vuelve a preguntar.');
    }
  }, [cambiar, contexto, nuevoId, pintar, responderTexto]);

  const confirmar = useCallback(async (id: string) => {
    const t = turnosRef.current.find((x) => x.id === id);
    const accion = t?.bloques.find((b): b is Extract<Bloque, { tipo: 'accion' }> => b.tipo === 'accion')?.accion;
    if (!t || !accion) return;
    cambiar(id, (x) => ({ ...x, accionEstado: 'aplicando' }));

    // La demo es de todos: se ve el flujo entero, pero nada se escribe.
    if (IS_DEMO_MODE) {
      cambiar(id, (x) => ({ ...x, accionEstado: 'aplicada', resultado: 'Es una demostración: en tu cuenta se aplicaría al instante.' }));
      return;
    }

    const lista = t.lote ?? [accion];
    const ids: string[] = [];
    let ultimoMensaje = '';
    for (const a of lista) {
      const r = await ejecutarAccion(a, opciones.current.perfilId);
      if (!r.ok) {
        reportarError(`asistente: accion fallida: ${r.error}`, { tipo: 'ia' });
        const motivo = falloAlAplicar(r.error);
        cambiar(id, (x) => ({
          ...x,
          accionEstado: 'cancelada',
          resultado: ids.length > 0 ? `Se aplicó solo en parte. ${motivo}` : motivo,
        }));
        if (ids.length > 0) opciones.current.onAgendaChanged();
        return;
      }
      ultimoMensaje = sinMarca(r.mensaje);
      if (r.accion_id) ids.push(r.accion_id);
    }
    opciones.current.onAgendaChanged();
    vibrar();
    const etiqueta = (accion as { resumen?: string }).resumen ?? '';
    cambiar(id, (x) => ({
      ...x,
      accionEstado: 'aplicada',
      // El mensaje del ejecutor repite el resumen, que ya se lee en la tarjeta.
      resultado: t.lote || ultimoMensaje.includes(etiqueta) ? undefined : ultimoMensaje,
      deshacer: ids.length > 0 ? { ids, etiqueta } : undefined,
    }));
    if (ids.length > 0) {
      temporizadores.current[id] = setTimeout(() => cambiar(id, (x) => ({ ...x, deshacer: undefined })), VENTANA_DESHACER_MS);
    }
  }, [cambiar]);

  const cancelar = useCallback((id: string) => {
    cambiar(id, (t) => ({ ...t, accionEstado: 'cancelada' }));
  }, [cambiar]);

  const deshacer = useCallback(async (id: string) => {
    const t = turnosRef.current.find((x) => x.id === id);
    if (!t?.deshacer || t.deshaciendo) return;
    clearTimeout(temporizadores.current[id]);
    cambiar(id, (x) => ({ ...x, deshaciendo: true }));
    for (const accionId of [...t.deshacer.ids].reverse()) {
      const r = await deshacerAccion(accionId, opciones.current.perfilId);
      if (!r.ok) {
        cambiar(id, (x) => ({ ...x, deshaciendo: false, deshacer: undefined, resultado: `No se ha podido deshacer. ${falloAlAplicar(r.error)}` }));
        return;
      }
    }
    opciones.current.onAgendaChanged();
    cambiar(id, (x) => ({ ...x, deshaciendo: false, deshacer: undefined, resultado: 'Deshecho.' }));
  }, [cambiar]);

  const responder = useCallback((bloque: Bloque, payload: unknown) => {
    if (bloque.tipo !== 'formulario' && bloque.tipo !== 'opciones') return;
    setRespuestas((prev) => ({ ...prev, [bloque.id]: payload }));
    const continuar = seguir.current[bloque.id];
    if (continuar) { delete seguir.current[bloque.id]; continuar(payload); return; }
    // Bloque del servidor: la respuesta vuelve como siguiente turno, igual que si se hubiera escrito.
    const texto = bloque.tipo === 'formulario'
      ? bloque.campos.map((c) => `${c.label}: ${(payload as Record<string, string | number>)[c.key] ?? ''}`).join(', ')
      : bloque.opciones.filter((x) => (payload as string[]).includes(x.valor)).map((x) => x.label).join(', ');
    if (texto) void enviar(texto);
  }, [enviar]);

  const abrirBloqueo = useCallback(() => {
    const id = nuevoId();
    setTurnos((prev) => [...prev, { id, pregunta: 'Bloquear', pensando: false, bloques: [], accionEstado: null }]);
    formularioBloqueo(id, { fecha: null, profesional: null, motivo: null });
  }, [formularioBloqueo, nuevoId]);

  // El alta rapida: nombre y telefono, lo mismo que el alta en sitio de la nueva cita. La ficha completa
  // sigue en Clientes. El boton dice lo que hace y es la propia persona quien rellena los datos.
  const abrirAltaClienta = useCallback((nombreInicial = '', telefonoInicial = '') => {
    const id = nuevoId();
    const bid = nuevoId('local-clienta');
    setTurnos((prev) => [...prev, {
      id, pregunta: 'Añadir clienta', pensando: false, accionEstado: null,
      bloques: [{
        tipo: 'formulario', id: bid, titulo: '', enviarLabel: 'Añadir clienta',
        campos: [
          { key: 'nombre', label: 'Nombre', tipo: 'texto', requerido: true, valor: nombreInicial },
          { key: 'telefono', label: 'Teléfono', tipo: 'tel', valor: telefonoInicial },
        ],
      }],
    }]);
    seguir.current[bid] = async (payload) => {
      const c = opciones.current;
      const v = payload as Record<string, string>;
      const nombre = String(v.nombre || '').trim();
      const telefono = String(v.telefono || '').trim();
      const nuevo = nuevoId();
      const poner = (texto: string, extra: Bloque[] = []) => {
        setTurnos((prev) => [...prev, { id: nuevo, pregunta: '', pensando: false, bloques: [{ tipo: 'texto', texto }, ...extra], accionEstado: null }]);
      };
      const repetida = telefono ? c.clientes.find((x) => mismoTelefono(x.telefono, telefono)) : null;
      if (repetida) { poner(`Ese teléfono ya es de ${repetida.nombre ?? 'otra clienta'}.`, [enlaceFicha(repetida.id)]); return; }
      if (IS_DEMO_MODE) { poner('Es una demostración: en tu cuenta se añadiría al instante.'); return; }
      // En E.164, que es como el portal y WhatsApp reconocen a una clienta cuando vuelve.
      const { data, error } = await supabase.from('clientes')
        .insert({ negocio_id: c.negocioId, nombre, telefono: telefonoParaGuardar(telefono) })
        .select('id').single();
      if (error) { poner(mensajeDeError(error, 'No se ha podido añadir. Vuelve a intentarlo.')); return; }
      poner(`${nombre} ya está en tus clientas.`, data?.id ? [enlaceFicha(data.id as string)] : []);
    };
  }, [nuevoId]);

  const reiniciar = useCallback(() => {
    setTurnos([]);
    setRespuestas({});
    seguir.current = {};
  }, []);

  return useMemo(() => ({
    turnos, respuestas, enviar, confirmar, cancelar, deshacer, responder, abrirBloqueo, abrirAltaClienta, reiniciar,
    ocupado: turnos.some((t) => t.pensando),
    pendiente: turnos.find((t) => t.accionEstado === 'pendiente') ?? null,
  }), [turnos, respuestas, enviar, confirmar, cancelar, deshacer, responder, abrirBloqueo, abrirAltaClienta, reiniciar]);
}
