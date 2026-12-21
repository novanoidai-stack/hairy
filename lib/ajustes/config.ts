// Configuracion del salon en `negocio_config.config`: tipos, valores por defecto y como se guarda.
//
// DEFECTOS tiene que decir lo mismo que el servidor cuando falta una clave (los `coalesce` de las
// funciones). Si no coinciden, la pantalla ensena un numero y se calcula con otro: la comision
// marcaba 30 % mientras `calcular_comisiones_periodo` usaba 15 %. Comprobado contra pg_proc el
// 6 nov 2026, incluida la migracion 20261106202318 (`reglas_reserva`).

export interface PlantillaTexto {
  nombre: string;
  texto: string;
}

export const ALERGIAS_HABITUALES = [
  'Parafenilendiamina (PPD)', 'Amoniaco', 'Resorcina', 'Persulfatos', 'Fragancias', 'Níquel', 'Látex',
];

export const DEFECTOS = {
  nombre: '',
  direccion: '',
  telefono: '',
  email: '',
  timezone: 'Europe/Madrid',
  tamanoTexto: 'pequeno' as string,
  // El perfil del negocio. Quien lo interpreta es lib/negocio/perfil.ts: 'auto' y {} quieren decir
  // «lo que toque por el tipo». El servidor no lee ninguna de las tres.
  tipoSalon: 'peluqueria' as string,
  tratamiento: 'auto' as string,
  modulos: {} as Record<string, boolean>,
  // Citas a domicilio (modulo domicilio). Las lee tambien el servidor, en config_domicilio():
  // el trayecto y la tarifa los pone el salon, nunca quien reserva. Listas vacias = sin limite.
  domicilioIdaMin: 20,
  domicilioVueltaMin: 20,
  domicilioTarifa: 0,
  domicilioEnPortal: false,
  domicilioCodigosPostales: [] as string[],
  // Donde atiende cada profesional ('salon' | 'domicilio'; sin apuntar, en los dos) y lo que no se
  // hace en casa. Los lee leerEquipoDomicilio()/leerSinServicios() de lib/portal/domicilio.ts.
  domicilioEquipo: {} as Record<string, string>,
  domicilioSinServicios: [] as string[],
  // Codigos postales con otro precio y otro trayecto: [{ nombre, codigos, tarifa, ida, vuelta }]. Los
  // lee leerZonas() (cliente) y config_domicilio() (servidor).
  domicilioZonas: [] as { nombre?: string; codigos?: string[]; tarifa?: number; ida?: number; vuelta?: number }[],
  // Reservas online. `reglas_reserva` trata 60 como 30: el portal solo sabe de 15 y 30.
  slotInterval: 15,
  antelacionGlobal: 0,
  antelacionMax: 60,
  permitirMismoDia: true,
  // 'auto' a proposito: 'manual' dejaria cada reserva esperando a alguien que no lo ha pedido.
  confirmacionModo: 'auto' as 'auto' | 'manual',
  confirmacionTimeout: 120,
  // El programa con el color y el logo del salon (lib/negocio/marca.ts). Apagado: nadie ve
  // cambiar su programa sin pedirlo.
  marcaEnPrograma: false,
  // Agenda
  defaultView: 'dia',
  startOfWeek: 'lun',
  showOutsideHours: false,
  compactEmpty: true,
  // 'siempre': quien nunca lo ha tocado conserva poder forzar la cita, con aviso antes de guardar.
  solapamiento: 'siempre',
  noShowGrace: 15,
  retrasoGrace: 10,
  contadorRetraso: true,
  recolocarRetraso: true,
  completarManual: false,
  reposoMargen: 0,
  alertaReposo: true,
  alertaReposoUmbral: 3,
  aprovecharReposo: true,
  agendaUmbralHuecoMin: 30,
  agendaMargenReaccionMin: 120,
  agendaMaxAdelantoMin: 240,
  // Comisiones
  comisionBase: 15,
  comisionBaseImporte: 'neto',
  comisionAddons: true,
  comisionPropinas: false,
  // Jornada
  mi_jornada_mostrar_importes: true,
  mi_jornada_mostrar_comision: false,
  control_horario_exigir_fichaje: false,
  control_horario_bloquear: false,
  control_horario_jornada_semanal: 40,
  control_horario_zona: 'Europe/Madrid',
  // Avisos
  notifConfirmacionActiva: true,
  notifRecordatorioActiva: true,
  notifRecordatorioHoras: 24,
  notifResenaActiva: true,
  notifSenalActiva: true,
  notifRetrasoActiva: true,
  notifCumpleanosActiva: false,
  notifCumpleanosDescuentoPct: 0,
  notifNoMolestar: false,
  notifNoMolestarInicio: '22:00',
  notifNoMolestarFin: '08:00',
  // Asistente
  asistenteAgendaActivo: false,
  asistenteProfesionalEscribe: false,
  briefingProactivoActivo: true,
  // Lista de espera
  listaEsperaMatchingActivo: false,
  listaEsperaVentanaMin: 30,
  listaEsperaMaxBloqueoHoras: 2,
  listaEsperaAntelacionMinHoras: 4,
  listaEsperaDesbloqueoDesde: 'primer_aviso',
  listaEsperaOfertaPideSenal: false,
  listaEsperaAvisarCaducado: false,
  // Senal
  depositoDinamicoActivo: false,
  depositoModoClasificacion: 'ambos' as 'auto' | 'manual' | 'ambos',
  depositoFactorRiesgo: 2,
  depositoUmbralFiableCompletadas: 3,
  depositoUmbralAltoNoShows: 2,
  depositoStaffExigir: false,
  depositoVipExento: true,
  depositoModoFianza: 'cobro' as 'cobro' | 'hold',
  depositoNoShowCapturaAuto: true,
  // Propinas
  propinasActivo: false,
  propinasSugeridas: [5, 10, 15] as number[],
  // Plantillas
  catalogoAlergias: [] as string[],
  plantillasFormula: [] as PlantillaTexto[],
  plantillasNota: [] as PlantillaTexto[],
  merma_pct: 8,
};

export type ConfigAjustes = typeof DEFECTOS;
export type ClaveAjuste = keyof ConfigAjustes;

// Lo que se pinta: lo guardado por encima de los defectos. SOLO para leer. Lo que vuelve a la BD
// nunca sale de aqui: si saliera, cada salon que abriese Ajustes escribiria defectos que no eligio.
export function conDefectos(guardado: Record<string, unknown> | null | undefined): ConfigAjustes {
  return { ...DEFECTOS, ...(guardado ?? {}) } as ConfigAjustes;
}

// Lo que se escribe: la fila tal como esta AHORA, mas lo tocado y nada mas. Conserva las claves que
// esta pantalla no conoce y las que han escrito otras (Clientes, Presupuestos, Chispa, onboarding).
export function fusionarCambios(
  actual: Record<string, unknown> | null | undefined,
  cambios: Partial<Record<string, unknown>>,
): Record<string, unknown> {
  return { ...(actual ?? {}), ...cambios };
}

// Un campo numerico se queda en '' mientras se borra para escribir otro: eso no se guarda. Uno de
// texto si: vaciar el correo del salon es un cambio de verdad.
export function esValorGuardable(clave: string, valor: unknown): boolean {
  if (valor === undefined) return false;
  if (typeof valor === 'number') return !Number.isNaN(valor);
  if (valor === '') return typeof (DEFECTOS as Record<string, unknown>)[clave] !== 'number';
  return true;
}

// Las plantillas viven en un JSON que han escrito manos distintas: la pantalla, los asistentes y las
// semillas. Hay notas guardadas como texto suelto y formulas con {producto, tono, tiempo}. Todo se
// lee igual para no ensenar filas vacias de algo que tiene contenido.
export function normalizarPlantilla(x: unknown): PlantillaTexto | null {
  if (typeof x === 'string') {
    const texto = x.trim();
    if (!texto) return null;
    return { nombre: texto.length > 40 ? `${texto.slice(0, 39).trimEnd()}…` : texto, texto };
  }
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const nombre = String(o.nombre ?? '').trim();
  const partes = [o.producto, o.tono, o.tiempo != null && o.tiempo !== '' ? `${o.tiempo} min` : null].filter(Boolean);
  const texto = String(o.texto ?? '').trim() || partes.join(' · ');
  if (!nombre && !texto) return null;
  return { nombre: nombre || texto.slice(0, 40), texto };
}

export function normalizarPlantillas(lista: unknown): PlantillaTexto[] {
  if (!Array.isArray(lista)) return [];
  return lista.flatMap((x) => {
    const p = normalizarPlantilla(x);
    return p ? [p] : [];
  });
}

// Una sola zona horaria para el salon: los fichajes no pueden ir por un reloj y el portal por otro.
export const ZONAS_HORARIAS = [
  { value: 'Europe/Madrid', label: 'Península y Baleares' },
  { value: 'Atlantic/Canary', label: 'Canarias' },
  { value: 'Europe/Lisbon', label: 'Portugal' },
  { value: 'Europe/London', label: 'Reino Unido' },
  { value: 'America/Mexico_City', label: 'México' },
];

export function cambiosDeZona(zona: string): Partial<ConfigAjustes> {
  return { timezone: zona, control_horario_zona: zona };
}

// El portal solo conoce 15 y 30: un 60 guardado se ensena como lo que hace de verdad.
export function intervaloEfectivo(valor: unknown): 15 | 30 {
  return Number(valor) === 15 || !(Number(valor) === 30 || Number(valor) === 60) ? 15 : 30;
}

// Normaliza un texto a enlace: minusculas, sin acentos, solo [a-z0-9-].
export function slugDe(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}
