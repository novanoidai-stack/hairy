// Indice y busqueda en memoria. Cero red al teclear: los datos se cargan antes de abrir y aqui solo
// se recorren. Una cartera de veinte mil clientas se recorre en milisegundos (hay test), lo caro de
// verdad seria pintar: por eso cada grupo sale recortado.
import { normalizar, palabras, puntuar, puntuarAproximado } from './texto.ts';
import { casaTelefono, consultaTelefono, indexarTelefono, pareceTelefono, type TelefonoIndexado } from './telefono.ts';
import { telefonoLegible } from '../clientes/telefono.ts';
import { diaClave, leerFecha } from './fechaHora.ts';
import type { EntradaCatalogo } from './catalogo.ts';
import { voz } from '../negocio/voz.ts';

export interface ClienteBusqueda { id: string; nombre: string | null; telefono: string | null; email?: string | null }
export interface ServicioBusqueda { id: string; nombre: string; precio?: number | null; duracion_activa_min?: number | null; duracion_espera_min?: number | null; activo?: boolean | null }
export interface ProfesionalBusqueda { id: string; nombre: string; activo?: boolean | null; profile_id?: string | null }
export interface CitaBusqueda {
  id: string; inicio: string; fin: string; estado: string;
  fin_activa?: string | null; fin_espera?: string | null;
  cliente_id: string | null; servicio_id: string | null; profesional_id: string | null;
  grupo_id?: string | null; cobrada?: boolean | null; oculta_en_calendario?: boolean | null;
}

interface Preparado<T> { dato: T; texto: string; palabras: string[] }

export interface Indice {
  // Telefonos y correo ya limpios: se recorren en cada tecla y la limpieza es lo que mas cuesta.
  clientes: (Preparado<ClienteBusqueda> & { email: string; telefono: TelefonoIndexado })[];
  servicios: Preparado<ServicioBusqueda>[];
  catalogo: Preparado<EntradaCatalogo>[];
  citas: CitaBusqueda[];
  clientePorId: Map<string, ClienteBusqueda>;
  servicioPorId: Map<string, ServicioBusqueda>;
  profesionalPorId: Map<string, ProfesionalBusqueda>;
  citasPorCliente: Map<string, CitaBusqueda[]>;
  // Cada cita se encuentra por clienta, servicio y profesional: se calcula una vez al indexar.
  citasPreparadas: (Preparado<CitaBusqueda> & { dia: string })[];
}

function preparar<T>(dato: T, texto: string): Preparado<T> {
  return { dato, texto: normalizar(texto), palabras: palabras(texto) };
}

export function crearIndice(d: {
  clientes: ClienteBusqueda[]; servicios: ServicioBusqueda[]; profesionales: ProfesionalBusqueda[];
  citas: CitaBusqueda[]; catalogo: EntradaCatalogo[];
}): Indice {
  const clientePorId = new Map(d.clientes.map((c) => [c.id, c]));
  const servicioPorId = new Map(d.servicios.map((s) => [s.id, s]));
  const profesionalPorId = new Map(d.profesionales.map((p) => [p.id, p]));
  const citasPorCliente = new Map<string, CitaBusqueda[]>();
  for (const c of d.citas) {
    if (!c.cliente_id) continue;
    const lista = citasPorCliente.get(c.cliente_id);
    if (lista) lista.push(c); else citasPorCliente.set(c.cliente_id, [c]);
  }
  return {
    clientes: d.clientes.map((c) => ({
      ...preparar(c, c.nombre ?? ''),
      email: normalizar(c.email),
      telefono: indexarTelefono(c.telefono),
    })),
    servicios: d.servicios.filter((s) => s.activo !== false).map((s) => preparar(s, s.nombre)),
    catalogo: d.catalogo.map((e) => preparar(e, `${e.titulo} ${e.claves.join(' ')}`)),
    citas: d.citas,
    clientePorId,
    servicioPorId,
    profesionalPorId,
    citasPorCliente,
    citasPreparadas: d.citas.map((c) => ({
      ...preparar(c, [
        c.cliente_id ? clientePorId.get(c.cliente_id)?.nombre : '',
        c.servicio_id ? servicioPorId.get(c.servicio_id)?.nombre : '',
        c.profesional_id ? profesionalPorId.get(c.profesional_id)?.nombre : '',
      ].filter(Boolean).join(' ')),
      dia: diaClave(new Date(c.inicio)),
    })),
  };
}

export type Resultado =
  | { tipo: 'clienta'; id: string; puntos: number; cliente: ClienteBusqueda; telefono: string }
  | { tipo: 'cita'; id: string; puntos: number; cita: CitaBusqueda }
  | { tipo: 'servicio'; id: string; puntos: number; servicio: ServicioBusqueda }
  | { tipo: 'catalogo'; id: string; puntos: number; entrada: EntradaCatalogo };

export interface Grupo { id: 'clientas' | 'citas' | 'servicios' | 'hacer' | 'ir'; titulo: string; filas: Resultado[] }

const TOPES = { clientas: 5, citas: 3, servicios: 3, hacer: 4, ir: 4 };
const ESTADOS_OCULTOS = new Set(['cancelada']);

// Las proximas primero; despues, de la mas reciente hacia atras.
function ordenCitas(ahora: number) {
  return (a: CitaBusqueda, b: CitaBusqueda) => {
    const ta = new Date(a.inicio).getTime();
    const tb = new Date(b.inicio).getTime();
    const fa = ta >= ahora;
    const fb = tb >= ahora;
    if (fa !== fb) return fa ? -1 : 1;
    return fa ? ta - tb : tb - ta;
  };
}

function top<T extends { puntos: number }>(lista: T[], n: number): T[] {
  return lista.sort((a, b) => b.puntos - a.puntos).slice(0, n);
}

// `empujes`: puntos de mas para las clientas que hoy importan (cita hoy, abierta hace poco). No cuelan
// a nadie que no case: solo deciden quien va primero entre dos Martas.
export function buscar(ix: Indice, consulta: string, ahora: number = Date.now(), empujes?: ReadonlyMap<string, number>): Grupo[] {
  const q = normalizar(consulta);
  if (q.length < 1) return [];
  const tokens = palabras(q);
  if (tokens.length === 0) return [];
  const esTelefono = pareceTelefono(consulta);

  // Sin formatear nada todavia: de veinte mil coincidencias solo se pintan cinco.
  const halladas: { c: ClienteBusqueda; puntos: number }[] = [];
  const qTel = esTelefono ? consultaTelefono(consulta) : '';
  for (const c of ix.clientes) {
    let p = esTelefono ? 0 : puntuar(q, tokens, c.texto, c.palabras);
    if (qTel && casaTelefono(c.telefono, qTel)) p = 95;
    if (!p && q.length >= 3 && c.email.startsWith(q)) p = 55;
    if (p) halladas.push({ c: c.dato, puntos: p + (empujes?.get(c.dato.id) ?? 0) });
  }
  // Solo se tira de la aproximada si no hay nada exacto: si no, "Maria" traeria a todas las Marias y Marinas.
  if (halladas.length === 0 && !esTelefono) {
    for (const c of ix.clientes) {
      const p = puntuarAproximado(tokens, c.palabras);
      if (p) halladas.push({ c: c.dato, puntos: p });
    }
  }
  const clientas: Resultado[] = top(halladas, TOPES.clientas).map(({ c, puntos }) => ({
    tipo: 'clienta', id: c.id, puntos, cliente: c, telefono: telefonoLegible(c.telefono),
  }));

  const citas: Extract<Resultado, { tipo: 'cita' }>[] = [];
  if (!esTelefono && q.length >= 2) {
    // "laura mañana", "viernes": el dia acota las citas y lo demas se busca dentro de ese dia.
    const fecha = leerFecha(q, new Date(ahora));
    const dia = fecha ? diaClave(fecha.fecha) : null;
    const qDia = fecha ? fecha.resto : q;
    const tokensDia = fecha ? palabras(qDia) : tokens;
    for (const c of ix.citasPreparadas) {
      if (ESTADOS_OCULTOS.has(c.dato.estado) || c.dato.oculta_en_calendario) continue;
      if (dia && c.dia !== dia) continue;
      const p = qDia ? puntuar(qDia, tokensDia, c.texto, c.palabras) : 80;
      if (p) citas.push({ tipo: 'cita', id: c.dato.id, puntos: dia ? Math.max(p, 80) : Math.min(p, 70), cita: c.dato });
    }
    citas.sort((a, b) => ordenCitas(ahora)(a.cita, b.cita));
  }

  const servicios: Resultado[] = [];
  if (!esTelefono) {
    for (const s of ix.servicios) {
      const p = puntuar(q, tokens, s.texto, s.palabras);
      if (p) servicios.push({ tipo: 'servicio', id: s.dato.id, puntos: Math.min(p, 75), servicio: s.dato });
    }
  }

  const hacer: Resultado[] = [];
  const ir: Resultado[] = [];
  if (!esTelefono) {
    for (const e of ix.catalogo) {
      const titulo = normalizar(e.dato.titulo);
      let p = puntuar(q, tokens, e.texto, e.palabras);
      // Aqui no vale "lo escrito esta dentro": "lla" no significa paLLAdio.
      if (p < 80) continue;
      // Con tres letras ya se sabe que no era un nombre: "cob" es Cobrar antes que la senora Cobo.
      // Con dos, "ca" sigue siendo antes Carmen que Caja: lo que mas se busca son clientas.
      if (titulo.startsWith(q)) p = q.length >= 3 ? 100 : 78;
      else p = Math.min(p, 72);
      const fila: Resultado = { tipo: 'catalogo', id: e.dato.id, puntos: p, entrada: e.dato };
      (e.dato.tipo === 'accion' ? hacer : ir).push(fila);
    }
  }

  const grupos: Grupo[] = [
    { id: 'clientas', titulo: voz('Clientas', 'Clientes'), filas: clientas },
    { id: 'hacer', titulo: 'Hacer', filas: top(hacer, TOPES.hacer) },
    { id: 'ir', titulo: 'Ir a', filas: top(ir, TOPES.ir) },
    { id: 'citas', titulo: 'Citas', filas: citas.slice(0, TOPES.citas) },
    { id: 'servicios', titulo: 'Servicios', filas: top(servicios, TOPES.servicios) },
  ];
  const mejor = (g: Grupo) => g.filas[0]?.puntos ?? 0;
  // sort estable: a igualdad de puntos manda el orden de arriba.
  return grupos.filter((g) => g.filas.length > 0).sort((a, b) => mejor(b) - mejor(a));
}

// Lo util de ahora, sin haber escrito nada: la siguiente cita que no este cancelada.
export function siguienteCita(citas: CitaBusqueda[], ahora: number = Date.now()): CitaBusqueda | null {
  let mejor: CitaBusqueda | null = null;
  let mejorT = Infinity;
  for (const c of citas) {
    if (c.estado !== 'pendiente' && c.estado !== 'confirmada') continue;
    if (c.oculta_en_calendario) continue;
    const t = new Date(c.inicio).getTime();
    if (t >= ahora && t < mejorT) { mejor = c; mejorT = t; }
  }
  return mejor;
}

// La cita que tocaria cobrar a una clienta: la ultima que ya empezo y sigue sin cobrar. Mismos
// estados que la lista de pendientes de Caja.
export function citaPorCobrar(citas: CitaBusqueda[], ahora: number = Date.now()): CitaBusqueda | null {
  let mejor: CitaBusqueda | null = null;
  let mejorT = -Infinity;
  for (const c of citas) {
    if (c.cobrada) continue;
    if (c.estado !== 'pendiente' && c.estado !== 'confirmada' && c.estado !== 'completada') continue;
    const t = new Date(c.inicio).getTime();
    if (t <= ahora && t > mejorT) { mejor = c; mejorT = t; }
  }
  return mejor;
}

// "Hoy 17:00", "Mañana 10:30", "Vie 7 nov, 10:30". Sin año: la ventana es de meses.
export function fechaCorta(iso: string, ahora: Date = new Date()): string {
  const d = new Date(iso);
  const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const dia0 = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia0(d) - dia0(ahora)) / 86400000);
  if (dias === 0) return `Hoy ${hora}`;
  if (dias === 1) return `Mañana ${hora}`;
  if (dias === -1) return `Ayer ${hora}`;
  const txt = d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
  return `${txt.charAt(0).toUpperCase()}${txt.slice(1)}, ${hora}`;
}

export function euros(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  return `${v.toLocaleString('es-ES', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })} €`;
}
