// Ordenes que se entienden sin asistente: "Bloquea mañana de 10 a 12", "Mueve a Marta a las 5".
//
// Por que aqui y no en la IA: el asistente del chat solo sabe confirmar y reenviar en bloque
// (SUPERFICIE_ACCIONES.chat), y estas dos son las que mas se repiten en un mostrador. Asi funcionan
// al instante, sin gastar tokens y tambien en un salon sin el addon de IA. El contrato no cambia:
// esto solo PROPONE; nada se escribe hasta que alguien pulsa el boton.
//
// Lo que decide si una cita cabe no se reescribe aqui: lo hace citaSolapaOcupacion al confirmar.
import { normalizar, palabras } from './texto.ts';
import type { CitaBusqueda, ClienteBusqueda, ProfesionalBusqueda } from './indice.ts';

export interface HoraDicha { h: number; m: number; ambigua: boolean }

const NUMEROS: Record<string, number> = {
  una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
};
const H = '(\\d{1,2}|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)';
// hora, minutos, "y media", "menos cuarto", franja del dia. Cinco grupos: ver leerHora.
const HORA = `${H}(?:[:.h](\\d{2}))?(?:\\s*(?:h|hs|horas)\\b)?(?:\\s+y\\s+(media|cuarto|\\d{1,2}))?(?:\\s+menos\\s+(cuarto|\\d{1,2}))?(?:\\s+de\\s+la\\s+(manana|tarde|noche)|\\s*(am|pm)\\b)?`;
const GRUPOS_HORA = 6;

function leerHora(g: (string | undefined)[]): HoraDicha | null {
  const base = g[0] ?? '';
  let h = NUMEROS[base] ?? Number(base);
  if (!Number.isFinite(h) || h > 24) return null;
  let m = g[1] ? Number(g[1]) : 0;
  if (g[2]) m = g[2] === 'media' ? 30 : g[2] === 'cuarto' ? 15 : Number(g[2]);
  if (g[3]) {
    m = 60 - (g[3] === 'cuarto' ? 15 : Number(g[3]));
    h -= 1;
  }
  if (m < 0 || m > 59) return null;
  const franja = g[4] ?? g[5];
  let ambigua = h >= 1 && h <= 12 && !g[1];
  if (g[1] && h >= 1 && h <= 7) ambigua = true;
  if (franja === 'tarde' || franja === 'noche' || franja === 'pm') { if (h < 12) h += 12; ambigua = false; }
  if (franja === 'manana' || franja === 'am') ambigua = false;
  return { h, m, ambigua };
}

// Un salon no abre a las cinco de la madrugada: "a las 5" son las 17:00. Por encima, hora tal cual.
export function hora24(hd: HoraDicha, despuesDe?: { h: number; m: number }): { h: number; m: number } {
  let h = hd.h;
  if (hd.ambigua && h >= 1 && h <= 7) h += 12;
  if (despuesDe && hd.ambigua && h < 12 && h * 60 + hd.m <= despuesDe.h * 60 + despuesDe.m) h += 12;
  return { h, m: hd.m };
}

const DIAS: Record<string, number> = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function dia0(d: Date): Date { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function masDias(d: Date, n: number): Date { const r = dia0(d); r.setDate(r.getDate() + n); return r; }

// Devuelve la fecha dicha y el texto sin ella. Hay que llamarla ya sin horas: si no, el "mañana" de
// "las 9 de la mañana" se leeria como el dia de despues.
export function leerFecha(n: string, hoy: Date): { fecha: Date; resto: string } | null {
  const quita = (m: RegExpExecArray) => `${n.slice(0, m.index)} ${n.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();
  let m = /\bpasado manana\b/.exec(n);
  if (m) return { fecha: masDias(hoy, 2), resto: quita(m) };
  m = /\b(para )?manana\b/.exec(n);
  if (m) return { fecha: masDias(hoy, 1), resto: quita(m) };
  m = /\b(para )?hoy\b/.exec(n);
  if (m) return { fecha: dia0(hoy), resto: quita(m) };
  m = /\b(?:al |el |este |para el |proximo )?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)(?: que viene| proximo)?\b/.exec(n);
  if (m) {
    const salto = ((DIAS[m[1]] - hoy.getDay() + 7) % 7) || 7;
    return { fecha: masDias(hoy, salto), resto: quita(m) };
  }
  m = new RegExp(`\\b(?:el |al |dia )?(\\d{1,2}) de (${MESES.join('|')})\\b`).exec(n);
  if (m) {
    const mes = MESES.indexOf(m[2]);
    let d = new Date(hoy.getFullYear(), mes, Number(m[1]));
    if (d < dia0(hoy)) d = new Date(hoy.getFullYear() + 1, mes, Number(m[1]));
    return { fecha: d, resto: quita(m) };
  }
  m = /\b(?:el |al |dia )?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/.exec(n);
  if (m) {
    const anyo = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : hoy.getFullYear();
    let d = new Date(anyo, Number(m[2]) - 1, Number(m[1]));
    if (!m[3] && d < dia0(hoy)) d = new Date(anyo + 1, Number(m[2]) - 1, Number(m[1]));
    return { fecha: d, resto: quita(m) };
  }
  m = /\b(?:el |al |dia )(\d{1,2})\b/.exec(n);
  if (m) {
    const num = Number(m[1]);
    if (num >= 1 && num <= 31) {
      let d = new Date(hoy.getFullYear(), hoy.getMonth(), num);
      if (d < dia0(hoy)) d = new Date(hoy.getFullYear(), hoy.getMonth() + 1, num);
      return { fecha: d, resto: quita(m) };
    }
  }
  return null;
}

function leerDuracion(n: string): { min: number; resto: string } | null {
  const m = /\b(?:durante )?(media hora|un cuarto de hora|cuarto de hora|una hora|(\d+) ?(minutos|minuto|min|horas|hora|h)\b)/.exec(n);
  if (!m) return null;
  let min = 0;
  if (m[1] === 'media hora') min = 30;
  else if (m[1].includes('cuarto')) min = 15;
  else if (m[1] === 'una hora') min = 60;
  else min = Number(m[2]) * (/^(h|hora|horas)$/.test(m[3]) ? 60 : 1);
  return { min, resto: `${n.slice(0, m.index)} ${n.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim() };
}

// "Optimiza mi agenda" se resuelve con el organizador de la agenda, que da varias estrategias y es
// determinista, en vez de con una propuesta unica de texto.
const FRASES_ORGANIZAR = [
  'optimiza mi agenda', 'optimizar mi agenda', 'optimiza la agenda', 'optimizar la agenda',
  'optimiza mi dia', 'organiza mi agenda', 'organizar mi agenda', 'organiza mi dia',
  'compactar los huecos', 'compacta mi agenda', 'junta mis citas', 'evitar retrasos',
  'compactar huecos', 'hay retrasos previstos', 'estrategias para mitigarlos',
  'sugerencias para compactar', 'reorganiza mi agenda',
];

export function pideOrganizarAgenda(texto: string): boolean {
  const t = normalizar(texto);
  return !!t && FRASES_ORGANIZAR.some((f) => t.includes(f));
}

export type Orden =
  | { tipo: 'mover'; quien: string; hora: HoraDicha | null; deltaMin: number | null; fecha: Date | null; profesional: string | null; desde: HoraDicha | null }
  | { tipo: 'bloquear'; desde: HoraDicha | null; hasta: HoraDicha | null; duracionMin: number | null; fecha: Date | null; resto: string };

const VERBO_MOVER = /^(mueve(?:me|la|lo)?|mover|pasa(?:me|la|lo)?|cambia(?:me|la|lo)?|reprograma|reagenda|aplaza|retrasa|adelanta)\b\s*/;
const VERBO_BLOQUEAR = /^(bloquea(?:me|r)?|bloqueo)\b\s*/;

export function interpretarOrden(texto: string, ahora: Date): Orden | null {
  const n = normalizar(texto).replace(/[¿?¡!,;]/g, ' ').replace(/\s+/g, ' ').trim();
  if (VERBO_BLOQUEAR.test(n)) return interpretarBloqueo(n.replace(VERBO_BLOQUEAR, ''), ahora);
  const v = VERBO_MOVER.exec(n);
  if (v) return interpretarMovimiento(n.slice(v[0].length), v[1], ahora);
  return null;
}

function interpretarBloqueo(resto0: string, ahora: Date): Orden {
  let resto = resto0;
  let desde: HoraDicha | null = null;
  let hasta: HoraDicha | null = null;
  let duracionMin: number | null = null;
  const rango = new RegExp(`\\b(?:de|desde|entre)\\s+(?:las?\\s+)?${HORA}\\s+(?:a|hasta|y)\\s+(?:las?\\s+)?${HORA}`).exec(resto);
  if (rango) {
    desde = leerHora(rango.slice(1, 1 + GRUPOS_HORA));
    hasta = leerHora(rango.slice(1 + GRUPOS_HORA, 1 + 2 * GRUPOS_HORA));
    resto = `${resto.slice(0, rango.index)} ${resto.slice(rango.index + rango[0].length)}`;
  } else {
    const una = new RegExp(`\\ba\\s+las?\\s+${HORA}`).exec(resto);
    if (una) {
      desde = leerHora(una.slice(1, 1 + GRUPOS_HORA));
      resto = `${resto.slice(0, una.index)} ${resto.slice(una.index + una[0].length)}`;
    }
  }
  const dur = leerDuracion(resto);
  if (dur) { duracionMin = dur.min; resto = dur.resto; }
  const f = leerFecha(resto.replace(/\s+/g, ' ').trim(), ahora);
  return { tipo: 'bloquear', desde, hasta, duracionMin, fecha: f?.fecha ?? null, resto: (f?.resto ?? resto).replace(/\s+/g, ' ').trim() };
}

function interpretarMovimiento(resto0: string, verbo: string, ahora: Date): Orden | null {
  let resto = resto0;
  let hora: HoraDicha | null = null;
  let desde: HoraDicha | null = null;
  let deltaMin: number | null = null;
  const destino = new RegExp(`\\b(?:a|para)\\s+las?\\s+${HORA}`).exec(resto);
  // "de las 11 a las 5": lo primero es de donde sale y solo sirve para saber cual de sus citas es.
  const origen = new RegExp(`\\bde\\s+las?\\s+${HORA}`).exec(resto);
  if (origen) {
    desde = leerHora(origen.slice(1, 1 + GRUPOS_HORA));
    resto = `${resto.slice(0, origen.index)} ${resto.slice(origen.index + origen[0].length)}`;
  }
  const destino2 = origen ? new RegExp(`\\b(?:a|para)\\s+las?\\s+${HORA}`).exec(resto) : destino;
  if (destino2) {
    hora = leerHora(destino2.slice(1, 1 + GRUPOS_HORA));
    resto = `${resto.slice(0, destino2.index)} ${resto.slice(destino2.index + destino2[0].length)}`;
  }
  if (/^(retrasa|adelanta|aplaza)/.test(verbo) && !hora) {
    const dur = leerDuracion(resto);
    if (dur) { deltaMin = verbo === 'adelanta' ? -dur.min : dur.min; resto = dur.resto; }
  }
  const f = leerFecha(resto.replace(/\s+/g, ' ').trim(), ahora);
  if (f) resto = f.resto;
  let profesional: string | null = null;
  const con = /\bcon ([a-z]+(?: [a-z]+)?)\s*$/.exec(resto.trim());
  if (con) { profesional = con[1]; resto = resto.trim().slice(0, con.index); }
  const quien = resto
    .replace(/^\s*(?:la cita de|cita de|la de|el de|a la|a|al|la|el|de)\s+/, '')
    .replace(/\s+(?:al|a|para|el|la)\s*$/, '')
    .trim();
  if (!quien || (!hora && deltaMin === null && !f && !profesional)) return null;
  return { tipo: 'mover', quien, hora, deltaMin, fecha: f?.fecha ?? null, profesional, desde };
}

// --- Resolver contra los datos del salon -------------------------------------------------------

export interface ContextoOrden {
  ahora: Date;
  negocioId: string;
  clientes: ClienteBusqueda[];
  citas: CitaBusqueda[];
  profesionales: ProfesionalBusqueda[];
  // 'self': solo su propia agenda. 'none' no llega aqui: se corta antes.
  alcance: 'all' | 'self';
  miProfesionalId: string | null;
}

export interface PropuestaMover {
  tipo: 'reagendar_cita';
  cita_id: string;
  nuevo_inicio: string;
  nuevo_fin: string;
  nuevo_fin_activa: string | null;
  nuevo_fin_espera: string | null;
  nuevo_profesional_id?: string;
  resumen: string;
  solapa: boolean;
}
export interface PropuestaBloquear {
  tipo: 'bloquear_hueco';
  negocio_id: string;
  profesional_id: string;
  profesional_nombre: string;
  inicio: string;
  fin: string;
  motivo: string | null;
  tipo_bloqueo: string;
  resumen: string;
  solapa: boolean;
}

export type Resolucion =
  | { estado: 'mensaje'; texto: string; citaId?: string; clienteId?: string }
  | { estado: 'elegir-cita'; titulo: string; citas: CitaBusqueda[] }
  | { estado: 'elegir-profesional'; titulo: string; profesionales: ProfesionalBusqueda[]; motivo: string | null }
  | { estado: 'faltan-horas'; fecha: Date | null; profesional: ProfesionalBusqueda | null; motivo: string | null }
  | { estado: 'mover'; propuesta: PropuestaMover; cita: CitaBusqueda; profesionalId: string; detalle: string }
  | { estado: 'bloquear'; propuestas: PropuestaBloquear[]; detalle: string; aviso: string | null };

function hhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// "hoy", "mañana" o "el viernes 7". Para la frase de confirmacion: tiene que leerse sola.
export function diaEnPalabras(d: Date, ahora: Date): string {
  const dias = Math.round((dia0(d).getTime() - dia0(ahora).getTime()) / 86400000);
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  const semana = d.toLocaleDateString('es-ES', { weekday: 'long' });
  const fecha = dias > 0 && dias < 7 ? `${d.getDate()}` : `${d.getDate()} de ${d.toLocaleDateString('es-ES', { month: 'long' })}`;
  return `el ${semana} ${fecha}`;
}

function buscarPorNombre<T extends { nombre: string | null }>(lista: T[], q: string): T[] {
  const tokens = palabras(q);
  if (tokens.length === 0) return [];
  return lista.filter((x) => {
    const p = palabras(x.nombre);
    return tokens.every((t) => p.some((w) => w.startsWith(t)));
  });
}

export function resolverMover(o: Extract<Orden, { tipo: 'mover' }>, c: ContextoOrden): Resolucion {
  const clientas = buscarPorNombre(c.clientes, o.quien);
  if (clientas.length === 0) return { estado: 'mensaje', texto: `No encuentro a nadie que se llame «${o.quien}». Prueba con el apellido o el teléfono.` };
  const ids = new Set(clientas.map((x) => x.id));
  const hoy0 = dia0(c.ahora).getTime();
  let citas = c.citas
    .filter((x) => x.cliente_id && ids.has(x.cliente_id))
    .filter((x) => x.estado === 'pendiente' || x.estado === 'confirmada')
    .filter((x) => new Date(x.inicio).getTime() >= hoy0)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  // Lo que ya ha pasado solo cuenta si no queda otra: la que importa es la que esta por venir.
  const porVenir = citas.filter((x) => new Date(x.fin).getTime() >= c.ahora.getTime());
  if (porVenir.length > 0) citas = porVenir;
  if (o.desde) {
    const de = hora24(o.desde);
    const exactas = citas.filter((x) => { const d = new Date(x.inicio); return d.getHours() === de.h && d.getMinutes() === de.m; });
    if (exactas.length > 0) citas = exactas;
  }
  if (citas.length === 0) {
    const nombre = clientas[0].nombre ?? o.quien;
    return { estado: 'mensaje', texto: clientas.length === 1 ? `${nombre} no tiene citas pendientes.` : `Ninguna clienta con ese nombre tiene citas pendientes.`, clienteId: clientas.length === 1 ? clientas[0].id : undefined };
  }
  // Varias personas distintas, o dos citas el mismo dia: decide quien lo pide. Una sola persona con
  // citas en dias distintos: la mas cercana, que es de la que se esta hablando.
  const personas = new Set(citas.map((x) => x.cliente_id));
  const primeraDia = dia0(new Date(citas[0].inicio)).getTime();
  const mismoDia = citas.filter((x) => dia0(new Date(x.inicio)).getTime() === primeraDia);
  if (personas.size > 1) return { estado: 'elegir-cita', titulo: '¿Cuál de ellas?', citas: citas.slice(0, 6) };
  if (mismoDia.length > 1) return { estado: 'elegir-cita', titulo: '¿Cuál de sus citas?', citas: mismoDia.slice(0, 6) };
  return proponerMovimiento(o, citas[0], c);
}

export function proponerMovimiento(o: Extract<Orden, { tipo: 'mover' }>, cita: CitaBusqueda, c: ContextoOrden): Resolucion {
  const nombre = (cita.cliente_id ? c.clientes.find((x) => x.id === cita.cliente_id)?.nombre : null) ?? 'la clienta';
  // Una cadena son varias filas que se mueven juntas: eso lo hace la agenda, no una orden suelta.
  if (cita.grupo_id) return { estado: 'mensaje', texto: `${nombre} viene con varias citas seguidas. Ábrela para moverlas juntas.`, citaId: cita.id };
  if (c.alcance === 'self' && cita.profesional_id !== c.miProfesionalId) {
    return { estado: 'mensaje', texto: 'Esa cita es de otra persona del equipo. Solo puedes mover las tuyas.' };
  }
  const antes = new Date(cita.inicio);
  let nuevo: Date;
  if (o.deltaMin !== null) {
    nuevo = new Date(antes.getTime() + o.deltaMin * 60000);
  } else {
    const base = o.fecha ?? dia0(antes);
    const h = o.hora ? hora24(o.hora) : { h: antes.getHours(), m: antes.getMinutes() };
    nuevo = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h.h, h.m);
  }
  let pro: ProfesionalBusqueda | undefined;
  if (o.profesional) {
    const hallados = buscarPorNombre(c.profesionales.filter((p) => p.activo !== false), o.profesional);
    if (hallados.length !== 1) return { estado: 'mensaje', texto: `No sé quién es «${o.profesional}» en tu equipo.` };
    pro = hallados[0];
    if (c.alcance === 'self' && pro.id !== c.miProfesionalId) return { estado: 'mensaje', texto: 'Solo puedes mover citas dentro de tu agenda.' };
  }
  const delta = nuevo.getTime() - antes.getTime();
  const cambiaPro = !!pro && pro.id !== cita.profesional_id;
  if (delta === 0 && !cambiaPro) return { estado: 'mensaje', texto: `${nombre} ya está a esa hora.`, citaId: cita.id };
  if (nuevo.getTime() < c.ahora.getTime()) return { estado: 'mensaje', texto: `Las ${hhmm(nuevo)} de ${diaEnPalabras(nuevo, c.ahora)} ya han pasado. Dime otra hora.` };

  const mueve = (iso?: string | null) => (iso ? new Date(new Date(iso).getTime() + delta).toISOString() : null);
  const mismoDia = dia0(nuevo).getTime() === dia0(antes).getTime();
  const destino = mismoDia ? `a las ${hhmm(nuevo)}` : `${diaEnPalabras(nuevo, c.ahora).replace(/^el /, 'al ')} a las ${hhmm(nuevo)}`;
  const proActual = cita.profesional_id ? c.profesionales.find((p) => p.id === cita.profesional_id)?.nombre : null;
  const proFinal = pro?.nombre ?? proActual;
  const resumen = `Mover a ${nombre} ${destino}${cambiaPro ? ` con ${pro?.nombre}` : ''}`;
  return {
    estado: 'mover',
    cita,
    profesionalId: pro?.id ?? cita.profesional_id ?? '',
    detalle: `Ahora: ${diaEnPalabras(antes, c.ahora)} a las ${hhmm(antes)}${proFinal ? `, con ${proActual ?? proFinal}` : ''}.`,
    propuesta: {
      tipo: 'reagendar_cita',
      cita_id: cita.id,
      nuevo_inicio: nuevo.toISOString(),
      nuevo_fin: mueve(cita.fin) as string,
      nuevo_fin_activa: mueve(cita.fin_activa),
      nuevo_fin_espera: mueve(cita.fin_espera),
      ...(cambiaPro && pro ? { nuevo_profesional_id: pro.id } : {}),
      resumen,
      solapa: false,
    },
  };
}

const TIPOS_MOTIVO: [RegExp, string][] = [
  [/\b(comida|comer|descanso|cafe|pausa|almuerzo)\b/, 'descanso'],
  [/\b(reunion|proveedor|comercial)\b/, 'reunion'],
  [/\b(curso|formacion|taller)\b/, 'formacion'],
  [/\b(vacaciones|libre)\b/, 'vacaciones'],
  [/\b(baja)\b/, 'baja'],
];
const RELLENO = new Set(['a', 'al', 'de', 'del', 'la', 'el', 'lo', 'los', 'las', 'para', 'por', 'me', 'mi', 'agenda', 'hueco', 'rato', 'horas', 'tiempo', 'y', 'con', 'que', 'tengo', 'hay']);

export function resolverBloquear(o: Extract<Orden, { tipo: 'bloquear' }>, c: ContextoOrden): Resolucion {
  const activos = c.profesionales.filter((p) => p.activo !== false);
  const libres = palabras(o.resto).filter((w) => !RELLENO.has(w));
  let elegidos: ProfesionalBusqueda[] = [];
  const motivoPalabras: string[] = [];
  for (const w of libres) {
    const hallados = activos.filter((p) => palabras(p.nombre).some((x) => x.startsWith(w) && w.length >= 3));
    if (hallados.length > 0 && elegidos.length === 0) elegidos = hallados;
    else motivoPalabras.push(w);
  }
  const motivo = motivoPalabras.length > 0 ? motivoPalabras.join(' ') : null;
  const mio = activos.find((p) => p.id === c.miProfesionalId) ?? null;
  if (c.alcance === 'self') {
    if (!mio) return { estado: 'mensaje', texto: 'Tu usuario no está unido a ningún profesional. Pídeselo a quien gestiona el salón.' };
    if (elegidos.length > 0 && !elegidos.some((p) => p.id === mio.id)) return { estado: 'mensaje', texto: 'Solo puedes bloquear tu propia agenda.' };
    elegidos = [mio];
  } else if (elegidos.length === 0 && activos.length === 1) {
    elegidos = activos;
  }
  if (!o.desde || (!o.hasta && !o.duracionMin)) {
    return { estado: 'faltan-horas', fecha: o.fecha, profesional: elegidos.length === 1 ? elegidos[0] : null, motivo };
  }
  if (elegidos.length !== 1) {
    return { estado: 'elegir-profesional', titulo: '¿A quién se lo bloqueo?', profesionales: elegidos.length > 1 ? elegidos : activos, motivo };
  }
  return proponerBloqueo(o, elegidos, motivo, c);
}

export function proponerBloqueo(
  o: Extract<Orden, { tipo: 'bloquear' }>,
  profesionales: ProfesionalBusqueda[],
  motivo: string | null,
  c: ContextoOrden,
): Resolucion {
  if (!o.desde) return { estado: 'mensaje', texto: 'Dime desde qué hora.' };
  const de = hora24(o.desde);
  const a = o.hasta ? hora24(o.hasta, de) : null;
  const base = o.fecha ?? dia0(c.ahora);
  let inicio = new Date(base.getFullYear(), base.getMonth(), base.getDate(), de.h, de.m);
  let fin = a
    ? new Date(base.getFullYear(), base.getMonth(), base.getDate(), a.h, a.m)
    : new Date(inicio.getTime() + (o.duracionMin ?? 60) * 60000);
  if (fin.getTime() <= inicio.getTime()) return { estado: 'mensaje', texto: 'La hora de fin tiene que ir después de la de inicio.' };
  // Sin dia dicho y con la franja ya pasada, se entiende mañana.
  if (!o.fecha && fin.getTime() <= c.ahora.getTime()) {
    inicio = new Date(inicio.getTime() + 86400000);
    fin = new Date(fin.getTime() + 86400000);
  }
  if (fin.getTime() <= c.ahora.getTime()) return { estado: 'mensaje', texto: 'Esa franja ya ha pasado. Dime otro día.' };

  const tipo = TIPOS_MOTIVO.find(([r]) => r.test(motivo ?? ''))?.[1] ?? 'otro';
  const dia = diaEnPalabras(inicio, c.ahora);
  const franja = `${dia} de ${hhmm(inicio)} a ${hhmm(fin)}`;
  const propuestas = profesionales.map((p): PropuestaBloquear => ({
    tipo: 'bloquear_hueco',
    negocio_id: c.negocioId,
    profesional_id: p.id,
    profesional_nombre: p.nombre,
    inicio: inicio.toISOString(),
    fin: fin.toISOString(),
    motivo,
    tipo_bloqueo: tipo,
    resumen: `Bloquear a ${p.nombre} ${franja}`,
    solapa: false,
  }));
  const ids = new Set(profesionales.map((p) => p.id));
  const pisadas = c.citas.filter((x) =>
    x.profesional_id && ids.has(x.profesional_id)
    && (x.estado === 'pendiente' || x.estado === 'confirmada')
    && new Date(x.inicio).getTime() < fin.getTime() && new Date(x.fin).getTime() > inicio.getTime());
  const aviso = pisadas.length === 0 ? null
    : pisadas.length === 1 ? 'Hay 1 cita en esa franja. No se cancela: tendrás que moverla tú.'
    : `Hay ${pisadas.length} citas en esa franja. No se cancelan: tendrás que moverlas tú.`;
  propuestas.forEach((p) => { p.solapa = pisadas.length > 0; });
  return { estado: 'bloquear', propuestas, detalle: motivo ? `Motivo: ${motivo}.` : '', aviso };
}
