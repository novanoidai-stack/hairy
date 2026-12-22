// Lo que se puede hacer o abrir desde "Busca o pide algo". Un solo catalogo para la barra de
// escritorio y la hoja del movil. Los filtros son los mismos que los de los menus: lo que el rol o
// el plan no permiten no aparece, en vez de aparecer y dar error al pulsarlo.
import { can, type Capability } from '@/lib/permissions';
import { incluyePlan, type FuncionPlan } from '@/lib/planes';
import { buscarAjustes } from '../ajustes/buscar.ts';
import { seccionDe } from '../ajustes/registro.ts';
import { voz } from '../negocio/voz.ts';
import { enUso, type Modulo } from '../negocio/perfil.ts';
import { local } from '../negocio/local.ts';

export type Hacer = 'nueva-cita' | 'bloquear' | 'anadir-clienta' | 'ensenar-pantalla';

export type Destino =
  | { ruta: string; params?: Record<string, string> }
  | { hacer: Hacer };

export interface EntradaCatalogo {
  id: string;
  tipo: 'accion' | 'pantalla' | 'ajuste';
  titulo: string;
  detalle?: string;
  claves: string[];
  destino: Destino;
  cap?: Capability;
  plan?: FuncionPlan;
  // Solo para el negocio que usa ese modulo. Ver lib/negocio/perfil.ts.
  modulo?: Modulo;
  // Solo para el negocio que tiene club de fichas. Lo enciende Mecha: ver lib/club/useClub.ts.
  club?: boolean;
  // Solo quien puede escribir en la agenda (lo decide asistenteWriteScope, no un rol suelto).
  escribeAgenda?: boolean;
  soloGestor?: boolean;
}

export const RUTA_AJUSTES = '/(tabs)/configuracion';

export const CATALOGO: EntradaCatalogo[] = [
  // --- Acciones directas ---
  { id: 'nueva-cita', tipo: 'accion', titulo: 'Nueva cita', claves: ['cita', 'reserva', 'reservar', 'crear cita', 'apuntar'], destino: { hacer: 'nueva-cita' } },
  { id: 'bloquear', tipo: 'accion', titulo: 'Bloquear', detalle: 'Un rato de la agenda', claves: ['bloqueo', 'ausencia', 'descanso', 'hueco', 'comida', 'pausa', 'vacaciones'], destino: { hacer: 'bloquear' }, escribeAgenda: true },
  { id: 'cobrar', tipo: 'accion', titulo: 'Cobrar', claves: ['cobro', 'pagar', 'pago', 'ticket', 'tpv'], destino: { ruta: '/(tabs)/caja' }, cap: 'config.ver' },
  { id: 'anadir-clienta', tipo: 'accion', titulo: voz('Añadir clienta', 'Añadir cliente'), claves: ['nueva clienta', 'nuevo cliente', 'crear clienta', 'alta', 'cliente'], destino: { hacer: 'anadir-clienta' }, cap: 'clientes.editar' },
  { id: 'abrir-caja', tipo: 'accion', titulo: 'Abrir caja', detalle: 'Apertura, arqueo y cierre del día', claves: ['arqueo', 'cierre de caja', 'cajon', 'efectivo', 'apertura'], destino: { ruta: '/(tabs)/caja' }, cap: 'config.ver' },
  { id: 'ensenar', tipo: 'accion', titulo: 'Enséñame esta pantalla', claves: ['ayuda', 'como funciona', 'guia', 'explicame'], destino: { hacer: 'ensenar-pantalla' } },

  // --- Pantallas ---
  { id: 'hoy', tipo: 'pantalla', titulo: 'Agenda', detalle: 'Las citas del día', claves: ['hoy', 'calendario', 'dia', 'inicio', 'citas'], destino: { ruta: '/(tabs)' } },
  { id: 'citas', tipo: 'pantalla', titulo: 'Citas', detalle: 'La lista de citas', claves: ['listado de citas', 'reservas'], destino: { ruta: '/(tabs)/citas' }, cap: 'agenda.ver_todas' },
  { id: 'lista-espera', tipo: 'pantalla', titulo: 'Lista de espera', claves: ['espera', 'waitlist'], destino: { ruta: '/(tabs)/lista-espera' }, cap: 'agenda.ver_todas', plan: 'lista_espera' },
  { id: 'clientes', tipo: 'pantalla', titulo: 'Clientes', claves: ['clientas', 'fichas', 'cartera'], destino: { ruta: '/(tabs)/clientes' }, cap: 'clientes.ver' },
  { id: 'mensajes', tipo: 'pantalla', titulo: 'Mensajes', detalle: 'La bandeja de WhatsApp y correo', claves: ['bandeja', 'whatsapp', 'conversaciones', 'chat'], destino: { ruta: '/(tabs)/bandeja' } },
  { id: 'caja', tipo: 'pantalla', titulo: 'Caja', claves: ['cobros', 'tickets', 'dinero'], destino: { ruta: '/(tabs)/caja' }, cap: 'config.ver' },
  { id: 'gastos', tipo: 'pantalla', titulo: 'Gastos', claves: ['compras', 'facturas de proveedor'], destino: { ruta: '/(tabs)/caja', params: { seccion: 'gastos' } }, cap: 'config.ver' },
  { id: 'presupuestos', tipo: 'pantalla', titulo: 'Presupuestos', claves: ['presupuesto', 'bodas', 'novias'], destino: { ruta: '/(tabs)/presupuestos' }, plan: 'presupuestos', modulo: 'presupuestos' },
  { id: 'salon', tipo: 'pantalla', titulo: local('Salón'), claves: ['negocio', 'resumen'], destino: { ruta: '/(tabs)/salon' } },
  { id: 'numeros', tipo: 'pantalla', titulo: 'Números', detalle: 'Facturación, ocupación y equipo', claves: ['informes', 'estadisticas', 'facturacion', 'metricas', 'registros'], destino: { ruta: '/(tabs)/informes' }, cap: 'informes.ver' },
  { id: 'equipo', tipo: 'pantalla', titulo: 'Equipo', claves: ['profesionales', 'empleados', 'turnos', 'nominas', 'comisiones'], destino: { ruta: '/(tabs)/equipo' }, cap: 'equipo.ver' },
  { id: 'mi-jornada', tipo: 'pantalla', titulo: 'Mi jornada', detalle: 'Tus fichajes y tus horas', claves: ['fichar', 'fichaje', 'horas', 'entrada', 'salida'], destino: { ruta: '/(tabs)/mi-jornada' } },
  { id: 'stock', tipo: 'pantalla', titulo: 'Stock', claves: ['inventario', 'productos', 'almacen', 'pedidos', 'tintes', 'tienda', 'apartados', 'apartado'], destino: { ruta: '/(tabs)/inventario' }, plan: 'inventario' },
  { id: 'campanas', tipo: 'pantalla', titulo: 'Campañas', claves: ['marketing', 'promociones', 'mensajes masivos'], destino: { ruta: '/(tabs)/campanas' }, cap: 'informes.ver', plan: 'recordatorios' },
  { id: 'resenas', tipo: 'pantalla', titulo: 'Reseñas', claves: ['opiniones', 'valoraciones', 'google'], destino: { ruta: '/(tabs)/resenas' }, plan: 'resenas' },
  { id: 'red', tipo: 'pantalla', titulo: 'Red a domicilio', detalle: 'Barberos con el sello de una barbería', claves: ['barberos a domicilio', 'sello', 'cuota', 'red de barberos'], destino: { ruta: '/(tabs)/red' }, cap: 'config.ver', modulo: 'domicilio' },
  { id: 'club', tipo: 'pantalla', titulo: 'Club', detalle: 'Fichas, premios y vales', claves: ['club de fichas', 'puntos', 'fidelizacion', 'premios', 'vale', 'canjear', 'sobres', 'ruleta'], destino: { ruta: '/(tabs)/club' }, club: true },
  { id: 'ajustes', tipo: 'pantalla', titulo: 'Ajustes', claves: ['configuracion', 'preferencias'], destino: { ruta: RUTA_AJUSTES } },
  { id: 'ayuda', tipo: 'pantalla', titulo: 'Ayuda', claves: ['manual', 'soporte', 'tutorial'], destino: { ruta: '/(tabs)/ayuda' } },
];

export interface Permisos {
  profile: { role?: string | null; plan?: string | null; ia_nivel?: string | null } | null | undefined;
  demo: boolean;
  puedeEscribirAgenda: boolean;
  club?: boolean;
}

export function entradaPermitida(e: EntradaCatalogo, p: Permisos): boolean {
  if (!enUso(e) || (e.club && !p.club)) return false;
  // Mientras carga el perfil no se ofrece nada que dependa de el: mejor una lista corta un instante
  // que enseñar Caja a quien luego no la tiene.
  if ((e.cap || e.plan || e.escribeAgenda) && !p.profile) return false;
  if (e.cap && !can(p.profile, e.cap)) return false;
  if (e.plan && !p.demo && !incluyePlan(p.profile, e.plan)) return false;
  if (e.escribeAgenda && !p.puedeEscribirAgenda) return false;
  return true;
}

export function catalogoPermitido(p: Permisos): EntradaCatalogo[] {
  return CATALOGO.filter((e) => entradaPermitida(e, p));
}

// Ajustes no se repite aqui: el mapa de que hay y como lo llama la gente es lib/ajustes/registro.ts,
// el mismo que usa el buscador de la propia pantalla. Un ajuste nuevo aparece en los dos sitios.
//
// Su buscador perdona mucho, que dentro de Ajustes es lo que se quiere. Aqui compite con las
// clientas: con otros resultados en pantalla solo entra lo que casa de verdad, y si no hay nada mas,
// tambien lo flojo.
const PUNTOS_CON_RESULTADOS = 10;
const PUNTOS_SIN_RESULTADOS = 5;
const TOPE_AJUSTES = 3;

export function ajustesPermitidos(consulta: string, p: Permisos, hayOtrosResultados: boolean): EntradaCatalogo[] {
  if (!p.profile || !can(p.profile, 'config.ver')) return [];
  const minimo = hayOtrosResultados ? PUNTOS_CON_RESULTADOS : PUNTOS_SIN_RESULTADOS;
  return buscarAjustes(consulta, 8)
    .filter((r) => r.puntos >= minimo)
    .filter((r) => {
      const plan = seccionDe(r.seccion)?.plan;
      return !plan || p.demo || incluyePlan(p.profile, plan);
    })
    .slice(0, TOPE_AJUSTES)
    .map((r): EntradaCatalogo => ({
      id: `ajuste-${r.tipo}-${r.id}`,
      tipo: 'ajuste',
      titulo: r.titulo,
      detalle: r.ayuda ?? seccionDe(r.seccion)?.titulo,
      claves: [],
      destino: { ruta: RUTA_AJUSTES, params: r.tipo === 'ajuste' ? { tab: r.seccion, ajuste: r.id } : { tab: r.seccion } },
    }));
}
