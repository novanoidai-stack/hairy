// Lo que se puede hacer o abrir desde "Busca o pide algo". Un solo catalogo para la barra de
// escritorio y la hoja del movil. Los filtros son los mismos que los de los menus: lo que el rol o
// el plan no permiten no aparece, en vez de aparecer y dar error al pulsarlo.
import { can, type Capability } from '@/lib/permissions';
import { incluyePlan, type FuncionPlan } from '@/lib/planes';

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
  // Solo quien puede escribir en la agenda (lo decide asistenteWriteScope, no un rol suelto).
  escribeAgenda?: boolean;
  soloGestor?: boolean;
}

const AJUSTES = '/(tabs)/configuracion';
const ajuste = (tab: string, titulo: string, detalle: string, claves: string[]): EntradaCatalogo => ({
  id: `ajuste-${tab}`, tipo: 'ajuste', titulo, detalle, claves, destino: { ruta: AJUSTES, params: { tab } },
});

export const CATALOGO: EntradaCatalogo[] = [
  // --- Acciones directas ---
  { id: 'nueva-cita', tipo: 'accion', titulo: 'Nueva cita', claves: ['cita', 'reserva', 'reservar', 'crear cita', 'apuntar'], destino: { hacer: 'nueva-cita' } },
  { id: 'bloquear', tipo: 'accion', titulo: 'Bloquear', detalle: 'Un rato de la agenda', claves: ['bloqueo', 'ausencia', 'descanso', 'hueco', 'comida', 'pausa', 'vacaciones'], destino: { hacer: 'bloquear' }, escribeAgenda: true },
  { id: 'cobrar', tipo: 'accion', titulo: 'Cobrar', claves: ['cobro', 'pagar', 'pago', 'ticket', 'tpv'], destino: { ruta: '/(tabs)/caja' }, cap: 'config.ver' },
  { id: 'anadir-clienta', tipo: 'accion', titulo: 'Añadir clienta', claves: ['nueva clienta', 'nuevo cliente', 'crear clienta', 'alta', 'cliente'], destino: { hacer: 'anadir-clienta' }, cap: 'clientes.editar' },
  { id: 'abrir-caja', tipo: 'accion', titulo: 'Abrir caja', detalle: 'Apertura, arqueo y cierre del día', claves: ['arqueo', 'cierre de caja', 'cajon', 'efectivo', 'apertura'], destino: { ruta: '/(tabs)/caja' }, cap: 'config.ver' },
  { id: 'ensenar', tipo: 'accion', titulo: 'Enséñame esta pantalla', claves: ['ayuda', 'como funciona', 'guia', 'explicame'], destino: { hacer: 'ensenar-pantalla' } },

  // --- Pantallas ---
  { id: 'hoy', tipo: 'pantalla', titulo: 'Hoy', detalle: 'La agenda', claves: ['agenda', 'calendario', 'dia', 'inicio'], destino: { ruta: '/(tabs)' } },
  { id: 'citas', tipo: 'pantalla', titulo: 'Citas', detalle: 'La lista de citas', claves: ['listado de citas', 'reservas'], destino: { ruta: '/(tabs)/citas' }, cap: 'agenda.ver_todas' },
  { id: 'lista-espera', tipo: 'pantalla', titulo: 'Lista de espera', claves: ['espera', 'waitlist'], destino: { ruta: '/(tabs)/lista-espera' }, cap: 'agenda.ver_todas', plan: 'lista_espera' },
  { id: 'clientes', tipo: 'pantalla', titulo: 'Clientes', claves: ['clientas', 'fichas', 'cartera'], destino: { ruta: '/(tabs)/clientes' }, cap: 'clientes.ver' },
  { id: 'mensajes', tipo: 'pantalla', titulo: 'Mensajes', detalle: 'La bandeja de WhatsApp y correo', claves: ['bandeja', 'whatsapp', 'conversaciones', 'chat'], destino: { ruta: '/(tabs)/bandeja' } },
  { id: 'caja', tipo: 'pantalla', titulo: 'Caja', claves: ['cobros', 'tickets', 'dinero'], destino: { ruta: '/(tabs)/caja' }, cap: 'config.ver' },
  { id: 'gastos', tipo: 'pantalla', titulo: 'Gastos', claves: ['compras', 'facturas de proveedor'], destino: { ruta: '/(tabs)/caja', params: { seccion: 'gastos' } }, cap: 'config.ver' },
  { id: 'presupuestos', tipo: 'pantalla', titulo: 'Presupuestos', claves: ['presupuesto', 'bodas', 'novias'], destino: { ruta: '/(tabs)/presupuestos' }, plan: 'presupuestos' },
  { id: 'salon', tipo: 'pantalla', titulo: 'Salón', claves: ['negocio', 'resumen'], destino: { ruta: '/(tabs)/salon' } },
  { id: 'numeros', tipo: 'pantalla', titulo: 'Números', detalle: 'Facturación, ocupación y equipo', claves: ['informes', 'estadisticas', 'facturacion', 'metricas', 'registros'], destino: { ruta: '/(tabs)/informes' }, cap: 'informes.ver' },
  { id: 'equipo', tipo: 'pantalla', titulo: 'Equipo', claves: ['profesionales', 'empleados', 'turnos', 'nominas', 'comisiones'], destino: { ruta: '/(tabs)/equipo' }, cap: 'equipo.ver' },
  { id: 'mi-jornada', tipo: 'pantalla', titulo: 'Mi jornada', detalle: 'Tus fichajes y tus horas', claves: ['fichar', 'fichaje', 'horas', 'entrada', 'salida'], destino: { ruta: '/(tabs)/mi-jornada' } },
  { id: 'stock', tipo: 'pantalla', titulo: 'Stock', claves: ['inventario', 'productos', 'almacen', 'pedidos', 'tintes'], destino: { ruta: '/(tabs)/inventario' }, plan: 'inventario' },
  { id: 'campanas', tipo: 'pantalla', titulo: 'Campañas', claves: ['marketing', 'promociones', 'mensajes masivos'], destino: { ruta: '/(tabs)/campanas' }, cap: 'informes.ver', plan: 'recordatorios' },
  { id: 'resenas', tipo: 'pantalla', titulo: 'Reseñas', claves: ['opiniones', 'valoraciones', 'google'], destino: { ruta: '/(tabs)/resenas' }, plan: 'resenas' },
  { id: 'ajustes', tipo: 'pantalla', titulo: 'Ajustes', claves: ['configuracion', 'preferencias'], destino: { ruta: AJUSTES } },
  { id: 'ayuda', tipo: 'pantalla', titulo: 'Ayuda', claves: ['manual', 'soporte', 'tutorial'], destino: { ruta: '/(tabs)/ayuda' } },

  // --- Ajustes. Las claves salen del buscador de Configuracion, que ya sabe como lo llama la gente ---
  ajuste('general', 'Datos del salón', 'Nombre, logo y dirección', ['nombre del negocio', 'logo', 'direccion', 'telefono', 'zona horaria', 'moneda']),
  ajuste('horarios', 'Horarios', 'Apertura, cierres y festivos', ['horario', 'apertura', 'festivos', 'vacaciones', 'cierres', 'turnos']),
  ajuste('servicios', 'Servicios y precios', 'Catálogo, duraciones y categorías', ['catalogo', 'precio', 'duracion', 'categorias', 'tarifa']),
  ajuste('agenda', 'Reglas de la agenda', 'Intervalos y vista', ['calendario', 'intervalos', 'franjas', 'columnas']),
  ajuste('recursos', 'Puestos', 'Lavacabezas, cabinas y sillones', ['lavacabezas', 'cabina', 'sillon', 'tocador', 'capacidad']),
  ajuste('comisiones', 'Comisiones', 'Porcentajes y reparto', ['comision', 'porcentaje', 'liquidacion', 'nomina']),
  ajuste('pagos', 'Pagos y señal', 'Datáfono, IVA y señales', ['senal', 'fianza', 'deposito', 'stripe', 'redsys', 'tpv', 'datafono', 'iva', 'propinas', 'reembolso', 'libro de tickets']),
  ajuste('presupuestos', 'Ajustes de presupuestos', 'Validez e IVA', ['cotizacion', 'validez']),
  ajuste('plantillas', 'Plantillas', 'Textos de WhatsApp, correo y SMS', ['mensajes', 'whatsapp', 'email', 'sms', 'texto predefinido']),
  ajuste('migracion_magica', 'Traer datos de otro programa', 'Importa clientas y precios', ['migracion', 'importar', 'csv', 'excel', 'traspaso']),
  ajuste('notificaciones', 'Recordatorios', 'Avisos y confirmaciones', ['recordatorio', 'aviso', 'confirmacion', 'notificaciones']),
  ajuste('politicas', 'Políticas', 'Cancelación y consentimientos', ['cancelacion', 'rgpd', 'consentimiento', 'privacidad', 'no show']),
  ajuste('reserva', 'Reserva online', 'Tu enlace, portal y QR', ['portal', 'enlace', 'qr', 'directorio', 'captcha', 'mapa']),
  ajuste('recompensas', 'Recompensas', 'Puntos y bonos', ['fidelizacion', 'puntos', 'bonos', 'premios']),
  ajuste('referidos', 'Invita y gana', 'Tu código para otros salones', ['referidos', 'invitar', 'codigo']),
  ajuste('accesos', 'Accesos y roles', 'Quién entra y qué ve', ['roles', 'empleados', 'cuentas', 'permisos', 'contrasena de empleado']),
  ajuste('cuenta', 'Tu cuenta', 'Plan, contraseña y baja', ['contrasena', 'plan', 'suscripcion', 'facturacion', 'eliminar cuenta', 'baja']),
];

export interface Permisos {
  profile: { role?: string | null; plan?: string | null; ia_nivel?: string | null } | null | undefined;
  demo: boolean;
  puedeEscribirAgenda: boolean;
}

export function entradaPermitida(e: EntradaCatalogo, p: Permisos): boolean {
  // Mientras carga el perfil no se ofrece nada que dependa de el: mejor una lista corta un instante
  // que enseñar Caja a quien luego no la tiene.
  if ((e.cap || e.plan || e.escribeAgenda) && !p.profile) return false;
  if (e.cap && !can(p.profile, e.cap)) return false;
  if (e.plan && !p.demo && !incluyePlan(p.profile, e.plan)) return false;
  if (e.escribeAgenda && !p.puedeEscribirAgenda) return false;
  // Los ajustes son de quien gestiona el salon, igual que Configuracion.
  if (e.tipo === 'ajuste' && !can(p.profile, 'config.ver')) return false;
  return true;
}

export function catalogoPermitido(p: Permisos): EntradaCatalogo[] {
  return CATALOGO.filter((e) => entradaPermitida(e, p));
}
