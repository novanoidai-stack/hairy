// Que filas se ven en "Busca o pide algo". Toda la decision esta aqui, sin React: que se ofrece, en
// que orden, y que pasa al pulsar cada una. La ventana solo pinta y obedece la intencion.
import { clasificarEntrada, leerDirecta } from './clasificar.ts';
import { diaClave, diaEnPalabras, leerFecha } from './fechaHora.ts';
import { RUTA_AJUSTES, type EntradaCatalogo, type Hacer } from './catalogo.ts';
import { buscar, citaPorCobrar, euros, fechaCorta, siguienteCita, type CitaBusqueda, type Indice, type Resultado } from './indice.ts';
import { normalizar, palabras, puntuar } from './texto.ts';
import { pareceTelefono } from './telefono.ts';
import { telefonoLegible } from '../clientes/telefono.ts';
import { voz } from '../negocio/voz.ts';

export type Intencion =
  | { tipo: 'abrir-clienta'; id: string }
  | { tipo: 'abrir-cita'; cita: CitaBusqueda }
  | { tipo: 'nueva-cita'; clienteId?: string; servicioId?: string }
  | { tipo: 'ir'; ruta: string; params?: Record<string, string> }
  | { tipo: 'hacer'; hacer: Hacer; nombre?: string; telefono?: string }
  | { tipo: 'pedir'; frase: string }
  | { tipo: 'seguir-conversacion' };

export interface Fila {
  clave: string;
  titulo: string;
  detalle?: string;
  pista?: string;
  // La fila que pasa la frase al asistente: el texto largo puede ocupar dos lineas.
  pedir?: boolean;
  intencion: Intencion;
  // Lo mismo con Cmd/Ctrl pulsado: en una clienta, una cita nueva en vez de su ficha.
  conModificador?: Intencion;
}

export interface Seccion { id: string; titulo?: string; filas: Fila[] }

export interface Pregunta { id: string; titulo: string; detalle?: string; frase: string }

export interface Senal { clave: string; titulo: string; detalle?: string; intencion: Intencion }

export interface ContextoFilas {
  indice: Indice;
  catalogo: EntradaCatalogo[];
  ahora: number;
  conversando: boolean;
  // La ultima pregunta de una conversacion que sigue viva, para poder volver a ella.
  conversacion: string | null;
  asistenteActivo: boolean;
  // Hay una orden que se resuelve sin asistente: "Bloquea mañana de 10 a 12".
  ordenLocal: boolean;
  // Quien puede activar el asistente, si le falta: se lo ofrecemos a quien puede hacer algo.
  puedeAjustes: boolean;
  recientes: string[];
  cobros: { total: number; nombres: string[] } | null;
  senales: Senal[];
  preguntas: Pregunta[];
  // Los ajustes dependen de saber si hay mas resultados: entran con mas exigencia si los hay.
  ajustes: (consulta: string, hayOtrosResultados: boolean) => EntradaCatalogo[];
}

const TOPE_PREGUNTAS = 3;
const TOPE_AL_PEDIR = 3;
const ACCIONES_DE_INICIO = new Set(['nueva-cita', 'bloquear', 'cobrar', 'anadir-clienta']);
const LARGO_MINIMO_ALTA = 3;
const EMPUJE_CITA_HOY = 3;
const EMPUJE_RECIENTE = 2;

function nombreDe(ix: Indice, id: string | null): string | null {
  return id ? (ix.clientePorId.get(id)?.nombre ?? null) : null;
}

function filaCita(c: CitaBusqueda, ctx: ContextoFilas, clave = `cita-${c.id}`): Fila {
  const ix = ctx.indice;
  const servicio = c.servicio_id ? ix.servicioPorId.get(c.servicio_id)?.nombre : null;
  const pro = c.profesional_id ? ix.profesionalPorId.get(c.profesional_id)?.nombre : null;
  return {
    clave,
    titulo: [nombreDe(ix, c.cliente_id) || voz('Sin clienta', 'Sin cliente'), servicio].filter(Boolean).join(' · '),
    detalle: [
      fechaCorta(c.inicio, new Date(ctx.ahora)),
      pro ? `con ${pro}` : '',
      c.estado === 'pendiente' ? 'sin confirmar' : '',
    ].filter(Boolean).join(' · '),
    pista: 'Abrir',
    intencion: { tipo: 'abrir-cita', cita: c },
  };
}

function filaEntrada(e: EntradaCatalogo): Fila {
  const intencion: Intencion = 'ruta' in e.destino
    ? { tipo: 'ir', ruta: e.destino.ruta, params: e.destino.params }
    : e.destino.hacer === 'nueva-cita' ? { tipo: 'nueva-cita' } : { tipo: 'hacer', hacer: e.destino.hacer };
  return { clave: e.id, titulo: e.titulo, detalle: e.detalle, pista: 'Abrir', intencion };
}

function filaClienta(id: string, nombre: string | null, telefono: string, ctx: ContextoFilas, clave: string): Fila {
  const proxima = siguienteCita(ctx.indice.citasPorCliente.get(id) ?? [], ctx.ahora);
  return {
    clave,
    titulo: nombre || 'Sin nombre',
    detalle: [telefono, proxima ? fechaCorta(proxima.inicio, new Date(ctx.ahora)) : ''].filter(Boolean).join(' · '),
    pista: 'Abrir ficha',
    intencion: { tipo: 'abrir-clienta', id },
    conModificador: { tipo: 'nueva-cita', clienteId: id },
  };
}

function filaResultado(r: Resultado, ctx: ContextoFilas): Fila {
  if (r.tipo === 'clienta') return filaClienta(r.id, r.cliente.nombre, r.telefono, ctx, `clienta-${r.id}`);
  if (r.tipo === 'cita') return filaCita(r.cita, ctx);
  if (r.tipo === 'servicio') {
    const s = r.servicio;
    const minutos = Number(s.duracion_activa_min ?? 0) + Number(s.duracion_espera_min ?? 0);
    return {
      clave: `servicio-${s.id}`,
      titulo: s.nombre,
      detalle: [minutos > 0 ? `${minutos} min` : '', s.precio != null ? euros(s.precio) : ''].filter(Boolean).join(' · '),
      pista: 'Nueva cita',
      intencion: { tipo: 'nueva-cita', servicioId: s.id },
    };
  }
  return filaEntrada(r.entrada);
}

// Sin nada escrito: lo que hace falta ahora mismo.
function seccionesAhora(ctx: ContextoFilas): Seccion[] {
  const ix = ctx.indice;
  const ahora: Fila[] = [];
  const siguiente = siguienteCita(ix.citas, ctx.ahora);
  if (siguiente) {
    const fila = filaCita(siguiente, ctx, 'ahora-siguiente');
    ahora.push({ ...fila, detalle: `Siguiente cita · ${fila.detalle}` });
  }
  if (ctx.cobros && ctx.cobros.total > 0) {
    ahora.push({
      clave: 'ahora-cobros',
      titulo: ctx.cobros.total === 1 ? '1 cobro pendiente' : `${ctx.cobros.total} cobros pendientes`,
      detalle: ctx.cobros.nombres.slice(0, 2).join(', '),
      pista: 'Ir a Caja',
      intencion: { tipo: 'ir', ruta: '/(tabs)/caja' },
    });
  }
  for (const s of ctx.senales.slice(0, 2)) {
    ahora.push({ clave: `senal-${s.clave}`, titulo: s.titulo, detalle: s.detalle, pista: 'Abrir', intencion: s.intencion });
  }
  const recientes = ctx.recientes
    .map((id) => ix.clientePorId.get(id))
    .filter((c): c is NonNullable<typeof c> => !!c)
    .slice(0, 3)
    .map((c) => filaClienta(c.id, c.nombre, telefonoLegible(c.telefono), ctx, `reciente-${c.id}`));
  const hacer = ctx.catalogo.filter((e) => ACCIONES_DE_INICIO.has(e.id)).map(filaEntrada);
  const seguir: Fila[] = ctx.conversacion !== null
    ? [{ clave: 'seguir', titulo: 'Volver a la conversación', detalle: ctx.conversacion || undefined, pista: 'Abrir', intencion: { tipo: 'seguir-conversacion' } }]
    : [];
  const preguntas = ctx.asistenteActivo ? ctx.preguntas.slice(0, TOPE_PREGUNTAS).map(filaPregunta) : [];
  return [
    { id: 'seguir', filas: seguir },
    { id: 'ahora', titulo: 'Ahora', filas: ahora },
    { id: 'recientes', titulo: voz('Últimas clientas', 'Últimos clientes'), filas: recientes },
    { id: 'hacer', titulo: 'Hacer', filas: hacer },
    { id: 'preguntas', titulo: 'Puedes pedir', filas: preguntas },
  ].filter((s) => s.filas.length > 0);
}

function filaPregunta(p: Pregunta): Fila {
  return { clave: `pregunta-${p.id}`, titulo: p.titulo, detalle: p.detalle, pista: 'Pedir', intencion: { tipo: 'pedir', frase: p.frase } };
}

// "ir a caja", "cobrar a Marta", "nueva cita para Marta": la accion ya viene con su destino.
function seccionesDirectas(texto: string, ctx: ContextoFilas): Seccion[] | null {
  const directa = leerDirecta(texto);
  if (!directa) return null;
  if (directa.verbo === 'ir') {
    const grupos = buscar(ctx.indice, directa.resto, ctx.ahora).filter((g) => g.id === 'ir' || g.id === 'hacer');
    const secciones = grupos.map((g): Seccion => ({ id: g.id, titulo: g.titulo, filas: g.filas.map((r) => filaResultado(r, ctx)) }));
    const ajustes = ctx.ajustes(directa.resto, secciones.length > 0).map(filaEntrada);
    if (ajustes.length > 0) secciones.push({ id: 'ajustes', titulo: 'Ajustes', filas: ajustes });
    return secciones.length > 0 ? secciones : null;
  }
  const accion = directa.verbo === 'cobrar' ? 'cobrar' : 'nueva-cita';
  if (!ctx.catalogo.some((e) => e.id === accion)) return null;
  const clientas = buscar(ctx.indice, directa.resto, ctx.ahora).find((g) => g.id === 'clientas')?.filas ?? [];
  const filas = clientas.flatMap((r): Fila[] => {
    if (r.tipo !== 'clienta') return [];
    const nombre = r.cliente.nombre || 'Sin nombre';
    if (directa.verbo === 'nueva-cita') {
      return [{ clave: `directa-${r.id}`, titulo: `Nueva cita para ${nombre}`, detalle: r.telefono, pista: 'Abrir', intencion: { tipo: 'nueva-cita', clienteId: r.id } }];
    }
    const cita = citaPorCobrar(ctx.indice.citasPorCliente.get(r.id) ?? [], ctx.ahora);
    const servicio = cita?.servicio_id ? ctx.indice.servicioPorId.get(cita.servicio_id)?.nombre : null;
    return [{
      clave: `directa-${r.id}`,
      titulo: `Cobrar a ${nombre}`,
      detalle: cita ? [servicio, fechaCorta(cita.inicio, new Date(ctx.ahora))].filter(Boolean).join(' · ') : 'Nada por cobrar. Ir a Caja',
      pista: 'Abrir',
      // La cita lleva su cobro como accion principal, con el importe y la señal ya calculados.
      intencion: cita ? { tipo: 'abrir-cita', cita } : { tipo: 'ir', ruta: '/(tabs)/caja' },
    }];
  });
  return filas.length > 0 ? [{ id: 'hacer', titulo: 'Hacer', filas }] : null;
}

// "mañana", "viernes": saltar a ese dia de la agenda.
function filaDia(normal: string, ctx: ContextoFilas): Fila | null {
  const f = leerFecha(normal, new Date(ctx.ahora));
  if (!f || f.resto) return null;
  return {
    clave: 'dia',
    titulo: `Ver ${diaEnPalabras(f.fecha, new Date(ctx.ahora))} en la agenda`,
    pista: 'Abrir',
    intencion: { tipo: 'ir', ruta: '/(tabs)', params: { fecha: diaClave(f.fecha) } },
  };
}

// Entre dos Martas, primero la que viene hoy y despues la que se acaba de abrir.
function empujesDe(ctx: ContextoFilas): Map<string, number> {
  const empujes = new Map<string, number>();
  const hoy = diaClave(new Date(ctx.ahora));
  for (const cita of ctx.indice.citas) {
    if (cita.cliente_id && diaClave(new Date(cita.inicio)) === hoy) empujes.set(cita.cliente_id, EMPUJE_CITA_HOY);
  }
  for (const id of ctx.recientes) empujes.set(id, (empujes.get(id) ?? 0) + EMPUJE_RECIENTE);
  return empujes;
}

function seccionesBusqueda(texto: string, ctx: ContextoFilas): Seccion[] {
  const c = clasificarEntrada(texto);
  const secciones: Seccion[] = seccionesDirectas(texto, ctx)
    ?? buscar(ctx.indice, texto, ctx.ahora, empujesDe(ctx)).map((g) => ({ id: g.id, titulo: g.titulo, filas: g.filas.map((r) => filaResultado(r, ctx)) }));

  const dia = filaDia(c.normal, ctx);
  if (dia) secciones.unshift({ id: 'dia', filas: [dia] });

  if (!secciones.some((s) => s.id === 'ajustes') && c.tipo !== 'telefono') {
    const ajustes = ctx.ajustes(texto, secciones.length > 0).map(filaEntrada);
    if (ajustes.length > 0) secciones.push({ id: 'ajustes', titulo: 'Ajustes', filas: ajustes });
  }

  if (ctx.asistenteActivo) {
    const q = normalizar(texto);
    const tokens = palabras(q);
    const preguntas = ctx.preguntas.filter((p) => {
      const titulo = normalizar(p.titulo);
      return puntuar(q, tokens, titulo, palabras(titulo)) >= 80;
    }).slice(0, 2);
    if (preguntas.length > 0) secciones.push({ id: 'preguntas', titulo: 'Puedes pedir', filas: preguntas.map(filaPregunta) });
  }

  const hayResultados = secciones.length > 0;
  const puedeAnadir = ctx.catalogo.some((e) => e.id === 'anadir-clienta');
  // Lo que no aparece y se puede dar de alta: quien busca a una clienta nueva ya la tiene escrita.
  if (!hayResultados && puedeAnadir && c.tipo !== 'frase' && c.tipo !== 'accion' && c.normal.length >= LARGO_MINIMO_ALTA) {
    const esTelefono = pareceTelefono(texto);
    const escrito = texto.trim();
    secciones.push({
      id: 'alta',
      filas: [{
        clave: 'alta',
        titulo: esTelefono ? voz(`Añadir clienta con el ${escrito}`, `Añadir cliente con el ${escrito}`) : `Añadir a ${escrito}`,
        detalle: voz('No está en tus clientas', 'No está en tus clientes'),
        pista: 'Abrir',
        intencion: { tipo: 'hacer', hacer: 'anadir-clienta', ...(esTelefono ? { telefono: escrito } : { nombre: escrito }) },
      }],
    });
  }

  if (c.tipo === 'telefono') return secciones;

  const puedePedir = ctx.asistenteActivo || ctx.ordenLocal;
  if (!puedePedir) {
    if (c.tipo === 'frase' && !hayResultados && ctx.puedeAjustes) {
      secciones.push({
        id: 'activar',
        filas: [{
          clave: 'activar',
          titulo: 'Para preguntas así hace falta el asistente',
          detalle: 'Se activa en Ajustes',
          pista: 'Abrir',
          intencion: { tipo: 'ir', ruta: RUTA_AJUSTES, params: { tab: 'asistente' } },
        }],
      });
    }
    return secciones;
  }

  const pedir: Seccion = {
    id: 'pedir',
    filas: [{
      clave: 'pedir',
      titulo: texto.trim(),
      detalle: ctx.ordenLocal ? 'Lo preparo y tú confirmas' : 'Pedírselo a Mecha',
      pista: 'Pedir',
      pedir: true,
      intencion: { tipo: 'pedir', frase: texto.trim() },
    }],
  };
  // En conversacion o con una frase clara, Intro sigue hablando; "nueva cita" sigue siendo una accion
  // aunque se escriba a mitad. Una frase solo por larga puede ser un nombre: si existe, primero ella.
  const primero = (ctx.conversando && c.tipo !== 'accion') || (c.tipo === 'frase' && (c.fuerte || !hayResultados));
  if (primero) return [pedir, ...secciones.map((s) => ({ ...s, filas: s.filas.slice(0, TOPE_AL_PEDIR) }))];
  // Una palabra con resultados no se pregunta: seria ruido en cada busqueda de un nombre.
  if (hayResultados && c.palabras < 2) return secciones;
  return [...secciones, pedir];
}

export function construirSecciones(texto: string, ctx: ContextoFilas): Seccion[] {
  if (clasificarEntrada(texto).tipo === 'vacio') return ctx.conversando ? [] : seccionesAhora(ctx);
  return seccionesBusqueda(texto, ctx);
}
