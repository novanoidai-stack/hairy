import { useEffect, useState, useMemo, useCallback, useRef, type ReactNode } from 'react';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { getUserProfile, canAccessConfig, isStaff } from '@/lib/auth';
import { roleOf } from '@/lib/permissions';
import { CATEGORIAS_PROFESIONAL } from '@/lib/constants';
import { DESIGN_TOKENS } from '@/lib/designTokens';
import { CATEGORY_COLOR_TOKENS, categoryColorHex, type CategoryColorToken } from '@/lib/categoryColors';
import { TabPresupuestoConceptos } from '@/components/config/TabPresupuestoConceptos';
import { MiPerfilProfesional } from '@/components/config/MiPerfilProfesional';
import { TabMigracionMagica } from '@/components/config/TabMigracionMagica';
import { ModalImportarTarifasIA } from '@/components/config/ModalImportarTarifasIA';
import { ModalTecnificarCatalogo } from '@/components/config/ModalTecnificarCatalogo';
import { TabVoz } from '@/components/config/TabVoz.web';
import { TabRecompensas } from '@/components/config/TabRecompensas.web';
import { TabRecursos } from '@/components/config/TabRecursos.web';
import { RECURSO_LABEL, TIPOS_RECURSO, type FaseRecurso, type TipoRecurso } from '@/lib/recursos';
import { SeccionSuscripcion } from '@/components/config/SeccionSuscripcion.web';
import { HubIA } from '@/components/config/HubIA';
import { SugerenciasServicios } from '@/components/config/SugerenciasServicios.web';
import qrcode from 'qrcode-generator';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { PageLoader } from '@/components/ui/DesignComponents';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { usePaginaManualVista } from '@/lib/hooks/usePaginaManualVista';
import { manualConfiguracion } from '@/lib/manuals/configuracion';
import { AvisoPrimeraVisita } from '@/components/manuals/AvisoPrimeraVisita.web';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { AvisosBell } from '@/components/avisos/AvisosBell';
import {
  Section, FieldRow, FieldStack, Toggle, NumberInput, STextInput, SSelect,
  Segmented, TimeInput, Badge, SoonBadge, SoonBanner, StatBox,
  Btn, IconBtn, ScopeChip, SettingsIcon,
} from '@/components/ui/SettingsAtoms';
import { listarAddonsDeServicio, type Addon } from '@/lib/datos/addons';
import { mensajeDeError } from '@/lib/errores';
import { reportarError } from '@/lib/reportarError';
import { esTamanoTexto, normalizarTamanoTexto, guardarYAplicarTamanoTexto, sincronizarTamanoTexto } from '@/lib/tamanoTexto';
import type { TamanoTexto } from '@/lib/tamanoTexto';
import {
  cargarCuentasEquipo, avisoDeAcceso, invitarAcceso, reenviarInvitacion, revocarAcceso,
  estadoLegible, consultarAltaDeAcceso,
  type CuentaEquipo, type RolInvitable, type AltaDeAcceso,
} from '@/lib/equipoAccesos';
import { DemoSpotlight } from '@/components/ui/DemoSpotlight';
import { traerAlFoco } from '@/lib/demoScroll';
import { useAppLang } from '@/lib/hooks/useAppLang';
import { APP_LANGS, type AppLang } from '@/lib/appI18n';
import { useAyudaIA } from '@/lib/hooks/useAyudaIA';
import { TarjetaAyudaIA } from '@/components/chispa/TarjetaAyudaIA.web';
import { registrarEventoIA } from '@/lib/registroUniversal';


const T = DESIGN_TOKENS;

// Fondo crema en TODOS los cuadros de texto de Configuracion. Una regla global
// (WebScrollbarStyles) fuerza `input/textarea { background: transparent !important }`
// para que el color lo ponga el marco que envuelve cada campo (los atomos de
// SettingsAtoms). Los inputs "crudos" sin ese marco salian blancos sobre la tarjeta.
// Esta clase, mas especifica que el selector global de elemento, restituye el crema.
if (typeof document !== 'undefined') {
  const id = 'cfg-fields-bg';
  if (!document.getElementById(id)) {
    const style = document.createElement('style');
    style.id = id;
    style.textContent = `
      .cfg-fields input, .cfg-fields textarea { background-color: #f6f1ea !important; }
      /* Chips e interruptores de esta pantalla: el fondo va inline, asi que el hover
         necesita !important y distinguir el activo para no volverlo gris. */
      .cfg-chip:hover:not(.is-active) {
        background: rgba(40,30,24,0.06) !important;
        border-color: rgba(40,30,24,0.20) !important;
      }
      .cfg-chip.is-active:hover { filter: brightness(0.96); }
      .cfg-chip { transition: all 0.15s ease; }
      /* Muestras de color: NO pueden usar m-btn-icon, su hover pisa el background. */
      .cfg-swatch { transition: transform 0.15s cubic-bezier(0.16,1,0.3,1); }
      .cfg-swatch:hover { transform: scale(1.15); }
      .cfg-link { transition: filter 0.15s ease; }
      .cfg-link:hover { text-decoration: underline; filter: brightness(0.9); }
      /* Alineadas al canon de lib/motion.tsx (.m-seg, .m-link). */
      .cfg-switch { transition: filter 0.15s ease; }
      .cfg-switch:hover { filter: brightness(1.06); }
    `;
    document.head.appendChild(style);
  }
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CategoriaServicio {
  id: string;
  negocio_id?: string;
  nombre: string;
  color: CategoryColorToken | string;
  orden: number;
  activo?: boolean;
  icono?: string;
}

interface Servicio {
  id?: string;
  nombre: string;
  precio: number;
  duracion_activa_min: number;
  categoria_id?: string | null;
  duracion_espera_min?: number;
  duracion_activa_extra_min?: number;
  duracion?: number;
  min_antelacion_min?: number;
  activo?: boolean;
  reservable_online?: boolean;
  prepago_requerido?: boolean;
  prepago_porcentaje?: number | null;
  prepago_cantidad_fija?: number | null;
  cancelacion_horas?: number | null;
  categoria_minima?: string | null;
  foto_url?: string | null;
  es_puntual?: boolean;
  recurso_tipo?: TipoRecurso | null;
  recurso_fase?: FaseRecurso | null;
}

interface Override {
  id?: string;
  professional_id: string;
  service_id: string;
  duracion?: number | null;
  duracion_espera_min?: number | null;
  duracion_activa_extra_min?: number | null;
  precio?: number | null;
  activo?: boolean | null;
}

interface DuracionProf {
  id?: string;
  profesional_id: string;
  servicio_id: string;
  duracion_activa_min: number;
  duracion_espera_min: number;
  duracion_activa_extra_min: number;
}

interface ServiceVariant {
  id?: string;
  servicio_id?: string;
  nombre: string;
  precio: number;
  duracion_activa_min: number;
  duracion_espera_min?: number;
  duracion_activa_extra_min?: number;
  activo?: boolean;
}

interface DiaHorario {
  abierto: boolean;
  apertura: string;
  cierre: string;
  pausa_inicio: string;
  pausa_fin: string;
}

interface ConfigState {
  nombre: string;
  direccion: string;
  telefono: string;
  email: string;
  moneda: string;
  timezone: string;
  brandColor: string;
  theme: string;
  // Tamanho del texto: ajuste de lectura que agranda toda la interfaz.
  // Se aplica al instante y se guarda por cuenta en negocio_config.
  tamanoTexto: 'pequeno' | 'mediano' | 'grande' | 'gigante';
  slotInterval: number;
  defaultView: string;
  startOfWeek: string;
  showOutsideHours: boolean;
  compactEmpty: boolean;
  antelacionGlobal: number;
  antelacionMax: number;
  permitirMismoDia: boolean;
  solapamiento: string;
  confirmacionModo: string;
  confirmacionTimeout: number;
  confirmacionNotificar: boolean;
  noShowGrace: number;
  retrasoGrace: number;
  contadorRetraso: boolean;
  recolocarRetraso: boolean;
  completarManual: boolean;
  reposoMargen: number;
  alertaReposo: boolean;
  alertaReposoUmbral: number;
  aprovecharReposo: boolean;
  comisionBase: number;
  comisionBaseImporte: string;
  comisionAddons: boolean;
  comisionPropinas: boolean;
  comisionPeriodo: string;
  bonusProducto: number;
  bonusObjetivo: boolean;
  bonusObjetivoImporte: number;
  bonusEstrella: boolean;
  // Mi jornada (panel del profesional). Claves en snake_case: las lee la RPC mi_jornada_resumen.
  mi_jornada_mostrar_importes: boolean;
  mi_jornada_mostrar_comision: boolean;
  // Control horario (registro de jornada). Claves en snake_case: las lee la RPC
  // jornada_config(). Ver migrations/control-horario-legal.sql.
  control_horario_exigir_fichaje: boolean;
  control_horario_bloquear: boolean;
  control_horario_jornada_semanal: number;
  control_horario_zona: string;
  // Notificaciones (gatean el motor de envio por salon)
  notifConfirmacionActiva: boolean;
  notifRecordatorioActiva: boolean;
  notifRecordatorioHoras: number;
  notifResenaActiva: boolean;
  notifSenalActiva: boolean;
  notifRetrasoActiva: boolean;
  // Felicitacion de cumpleanos (gatea el motor n8n: RPC cumpleanos_para_felicitar).
  notifCumpleanosActiva: boolean;
  notifCumpleanosDescuentoPct: number;
  notifNoMolestar: boolean;
  notifNoMolestarInicio: string;
  notifNoMolestarFin: string;
  // Asistente de agenda (IA)
  asistenteAgendaActivo: boolean;
  asistenteProfesionalEscribe: boolean;
  asistenteEffort: 'low' | 'medium' | 'high';
  chispaVozId: string;
  // Briefing proactivo de Chispa (Sesion 6 PLAN-IA-CHISPA): default ON para no
  // apagar por sorpresa el briefing ya en produccion (ver ChispaLauncher.web.tsx).
  briefingProactivoActivo: boolean;
  // Lista de espera (matching automatico de huecos)
  listaEsperaMatchingActivo: boolean;
  listaEsperaVentanaMin: number;
  listaEsperaMaxBloqueoHoras: number;
  listaEsperaAntelacionMinHoras: number;
  listaEsperaDesbloqueoDesde: string;
  listaEsperaOfertaPideSenal: boolean;
  listaEsperaAvisarCaducado: boolean;
  // Depositos dinamicos por perfil de riesgo del cliente
  depositoDinamicoActivo: boolean;
  depositoModoClasificacion: 'auto' | 'manual' | 'ambos';
  depositoFactorRiesgo: number;
  depositoUmbralFiableCompletadas: number;
  depositoUmbralAltoNoShows: number;
  depositoStaffExigir: boolean;
  depositoVipExento: boolean;
  // Modo de fianza: cobrar la senal o retenerla (hold) y capturar solo en no-show
  depositoModoFianza: 'cobro' | 'hold';
  depositoNoShowCapturaAuto: boolean;
  // Propinas en el pago del total (QR / enlace)
  propinasActivo: boolean;
  propinasSugeridas: number[];
  // Plantillas reutilizables (catalogos del salon)
  catalogoAlergias: string[];
  plantillasFormula: PlantillaTexto[];
  plantillasNota: PlantillaTexto[];
}

interface PlantillaTexto {
  nombre: string;
  texto: string;
}

interface AccountInfo {
  nombre: string;
  apellido: string;
  email: string;
  role: string;
  nombreNegocio: string;
  negocioId: string;
  telefono: string;
  creadoEn: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

interface TabDef {
  id: string;
  label: string;
  icon: string;
  section: string;
  soon?: boolean;
}

const TABS: TabDef[] = [
  { id: 'general',        label: 'General',        icon: 'building',  section: 'Negocio' },
  { id: 'horarios',       label: 'Horarios',       icon: 'clock',     section: 'Negocio' },
  { id: 'servicios',      label: 'Servicios',      icon: 'scissors',  section: 'Operativa' },
  { id: 'agenda',         label: 'Agenda',         icon: 'calendar',  section: 'Operativa' },
  { id: 'recursos',       label: 'Puestos',        icon: 'building',  section: 'Operativa' },
  { id: 'comisiones',     label: 'Comisiones',     icon: 'percent',   section: 'Operativa' },
  { id: 'pagos',          label: 'Pagos',          icon: 'card',      section: 'Operativa' },
  { id: 'presupuestos',   label: 'Presupuestos',   icon: 'copy',      section: 'Operativa' },
  { id: 'plantillas',     label: 'Plantillas',     icon: 'copy',      section: 'Operativa' },
  { id: 'migracion_magica', label: 'Migración Mágica', icon: 'zap', section: 'Operativa' },
  { id: 'notificaciones', label: 'Notificaciones', icon: 'bell',      section: 'Comunicacion' },
  { id: 'politicas',      label: 'Politicas',      icon: 'shield',    section: 'Comunicacion' },
  { id: 'reserva',        label: 'Reserva online', icon: 'globe',     section: 'Comunicacion' },
  { id: 'recompensas',    label: 'Recompensas',    icon: 'star',      section: 'Comunicacion' },
  { id: 'referidos',      label: 'Invita y gana',  icon: 'gift',      section: 'Cuenta' },
  { id: 'accesos',        label: 'Accesos y roles', icon: 'shield',   section: 'Cuenta' },
  { id: 'cuenta',         label: 'Cuenta',         icon: 'lock',      section: 'Cuenta' },
  { id: 'soporte',        label: 'Soporte',        icon: 'mail',      section: 'Cuenta' },
];

const TAB_SECTIONS = [
  { name: 'Negocio',       items: TABS.filter(t => t.section === 'Negocio') },
  { name: 'Operativa',     items: TABS.filter(t => t.section === 'Operativa') },
  { name: 'Comunicacion',  items: TABS.filter(t => t.section === 'Comunicacion') },
  { name: 'Cuenta',        items: TABS.filter(t => t.section === 'Cuenta') },
];

// Indice de conceptos por pestana para el buscador de Configuracion. No es el
// nombre (ese ya se busca aparte): son los terminos y sinonimos que la gente
// escribe para llegar a cada ajuste. Al anadir un ajuste importante a una
// pestana, agrega aqui su palabra clave para que el buscador lo encuentre.
const TAB_KEYWORDS: Record<string, string[]> = {
  general: ['nombre del negocio', 'logo', 'direccion', 'telefono', 'email', 'tipo de salon', 'zona horaria', 'moneda', 'datos del salon'],
  horarios: ['horario', 'apertura', 'cierre', 'dias', 'festivos', 'vacaciones', 'cierres', 'jornada', 'turnos'],
  servicios: ['catalogo', 'precio', 'duracion', 'categorias', 'tarifa', 'lista de precios'],
  agenda: ['calendario', 'intervalos', 'franjas', 'huecos', 'columnas', 'vista', 'reglas de agenda', 'reserva de tiempo'],
  recursos: ['puestos', 'lavacabezas', 'pila', 'cabina', 'sillon', 'tocador', 'aparatologia', 'laser', 'capacidad', 'cuello de botella', 'sitio'],
  comisiones: ['comision', 'porcentaje', 'empleados', 'liquidacion', 'nomina', 'reparto'],
  pagos: ['stripe', 'redsys', 'pasarela', 'tpv', 'datafono', 'tarjeta', 'iva', 'fiscalidad', 'verifactu', 'factura', 'propinas', 'senal', 'fianza', 'deposito', 'reembolso', 'devolucion', 'cobro', 'cobrar', 'conectar con stripe', 'cuenta bancaria', 'banco'],
  presupuestos: ['presupuesto', 'cotizacion', 'validez', 'iva'],
  plantillas: ['plantillas', 'mensajes', 'whatsapp', 'email', 'sms', 'texto predefinido'],
  migracion_magica: ['migracion', 'importar', 'csv', 'excel', 'foto', 'migrar precios', 'migrar clientes', 'traspaso', 'importacion'],
  notificaciones: ['recordatorio', 'aviso', 'confirmacion', 'whatsapp', 'email', 'sms', 'recordatorios'],
  politicas: ['politica de cancelacion', 'cancelacion', 'rgpd', 'consentimiento', 'privacidad', 'terminos', 'proteccion de datos', 'no presentado', 'no show'],
  reserva: ['portal', 'reserva online', 'enlace', 'slug', 'qr', 'directorio', 'marketplace', 'disponibilidad', 'captcha', 'coordenadas', 'direccion', 'mapa', 'fotos del local', 'resenas de google', 'buscador de salones', 'analytics'],
  recompensas: ['fidelizacion', 'puntos', 'bonos', 'tarjeta de puntos', 'premios'],
  referidos: ['referidos', 'invitar', 'codigo', 'amigos'],
  accesos: ['roles', 'empleados', 'cuentas', 'invitar', 'permisos', 'staff', 'contrasena de empleado', 'trabajadores'],
  cuenta: ['contrasena', 'email', 'plan', 'suscripcion', 'facturacion', 'cerrar sesion', 'eliminar cuenta', 'baja'],
  soporte: ['soporte', 'ayuda', 'contacto', 'incidencia', 'problema'],
};

// Quita acentos y pasa a minusculas para que el buscador case "senal"/"señal".
const normalizarBusqueda = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Subraya (acento fuego) la parte del texto que coincide con lo buscado.
function resaltarCoincidencia(texto: string, q: string): ReactNode {
  const query = q.trim();
  if (!query) return texto;
  const idx = texto.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return texto;
  return (
    <>
      {texto.slice(0, idx)}
      <span style={{ textDecoration: 'underline', textDecorationColor: '#f4501e', textUnderlineOffset: 2, color: '#c0260a', fontWeight: 700 }}>
        {texto.slice(idx, idx + query.length)}
      </span>
      {texto.slice(idx + query.length)}
    </>
  );
}

// Devuelve un trozo corto del texto centrado en la coincidencia, para mostrar
// en el panel de resultados "coincide con …texto…".
function extraerFragmento(texto: string, q: string): string {
  const query = q.trim();
  const idx = texto.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return texto.slice(0, 44).trim();
  const ini = Math.max(0, idx - 18);
  const fin = Math.min(texto.length, idx + query.length + 26);
  return (ini > 0 ? '…' : '') + texto.slice(ini, fin).trim() + (fin < texto.length ? '…' : '');
}

const DAY_LABELS = ['Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes', 'Sabado', 'Domingo'];

const DEFAULT_CONFIG: ConfigState = {
  nombre: '', direccion: '', telefono: '', email: '',
  moneda: 'EUR', timezone: 'Europe/Madrid',
  brandColor: '#f4501e', theme: 'dark', tamanoTexto: 'pequeno',
  slotInterval: 15, defaultView: 'dia', startOfWeek: 'lun',
  showOutsideHours: false, compactEmpty: true,
  antelacionGlobal: 60, antelacionMax: 60, permitirMismoDia: true,
  solapamiento: 'reposo', confirmacionModo: 'manual',
  confirmacionTimeout: 120, confirmacionNotificar: true,
  noShowGrace: 15, retrasoGrace: 10, contadorRetraso: true, recolocarRetraso: true,
  completarManual: false,
  reposoMargen: 5, alertaReposo: true, alertaReposoUmbral: 3, aprovecharReposo: true,
  comisionBase: 30, comisionBaseImporte: 'neto',
  comisionAddons: true, comisionPropinas: false, comisionPeriodo: 'mensual',
  bonusProducto: 10, bonusObjetivo: true, bonusObjetivoImporte: 250, bonusEstrella: false,
  mi_jornada_mostrar_importes: true, mi_jornada_mostrar_comision: false,
  control_horario_exigir_fichaje: false, control_horario_bloquear: false,
  control_horario_jornada_semanal: 40, control_horario_zona: 'Europe/Madrid',
  notifConfirmacionActiva: true, notifRecordatorioActiva: true, notifRecordatorioHoras: 24,
  notifResenaActiva: true, notifSenalActiva: true, notifRetrasoActiva: true,
  notifCumpleanosActiva: false, notifCumpleanosDescuentoPct: 0,
  notifNoMolestar: false, notifNoMolestarInicio: '22:00', notifNoMolestarFin: '08:00',
  asistenteAgendaActivo: false, asistenteProfesionalEscribe: false, asistenteEffort: 'medium', chispaVozId: 'ef_dora',
  briefingProactivoActivo: true,
  listaEsperaMatchingActivo: false, listaEsperaVentanaMin: 30, listaEsperaMaxBloqueoHoras: 2,
  listaEsperaAntelacionMinHoras: 4, listaEsperaDesbloqueoDesde: 'primer_aviso',
  listaEsperaOfertaPideSenal: false, listaEsperaAvisarCaducado: false,
  depositoDinamicoActivo: false, depositoModoClasificacion: 'ambos', depositoFactorRiesgo: 2,
  depositoUmbralFiableCompletadas: 3, depositoUmbralAltoNoShows: 2, depositoStaffExigir: false,
  depositoVipExento: true, depositoModoFianza: 'cobro', depositoNoShowCapturaAuto: true,
  propinasActivo: false, propinasSugeridas: [5, 10, 15],
  catalogoAlergias: ['Parafenilendiamina (PPD)', 'Amoniaco', 'Resorcina', 'Persulfatos', 'Fragancias', 'Niquel', 'Latex'],
  plantillasFormula: [],
  plantillasNota: [],
};

const DEFAULT_DIA: DiaHorario = { abierto: false, apertura: '09:00', cierre: '20:00', pausa_inicio: '', pausa_fin: '' };

const INITIAL_HORARIOS: Record<number, DiaHorario> = {
  0: { abierto: true,  apertura: '09:00', cierre: '20:00', pausa_inicio: '14:00', pausa_fin: '16:00' },
  1: { abierto: true,  apertura: '09:00', cierre: '20:00', pausa_inicio: '14:00', pausa_fin: '16:00' },
  2: { abierto: true,  apertura: '09:00', cierre: '20:00', pausa_inicio: '14:00', pausa_fin: '16:00' },
  3: { abierto: true,  apertura: '10:00', cierre: '21:00', pausa_inicio: '',      pausa_fin: '' },
  4: { abierto: true,  apertura: '10:00', cierre: '21:00', pausa_inicio: '',      pausa_fin: '' },
  5: { abierto: true,  apertura: '09:00', cierre: '15:00', pausa_inicio: '',      pausa_fin: '' },
  6: { abierto: false, apertura: '10:00', cierre: '14:00', pausa_inicio: '',      pausa_fin: '' },
};

const ROL_LABEL: Record<string, string> = {
  auxiliar: 'Auxiliar', oficial: 'Oficial', oficial_mayor: 'Oficial mayor',
  estilista_senior: 'Estilista senior', direccion: 'Direccion',
};

const ROLE_LABEL: Record<string, string> = {
  owner: 'Propietario', admin: 'Administrador', employee: 'Profesional',
};

// Canal de contacto oficial (mismo que en las paginas legales de la landing)
const SOPORTE_EMAIL = 'novanoidai@gmail.com';
const SOPORTE_TEL = '+34690792975';

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function ConfiguracionWeb() {
  const { isMobile, isTablet } = useResponsive();
  const [tab, setTab] = useState<string | null>(null);
  const [buscarTab, setBuscarTab] = useState('');
  // Palabra a subrayar DENTRO del contenido de la pestana (al abrir un resultado).
  const [terminoResaltado, setTerminoResaltado] = useState('');
  // Indice de texto real por pestana (se llena al ver cada pestana) para que el
  // buscador encuentre cualquier palabra, no solo los conceptos de TAB_KEYWORDS.
  const indiceTextoRef = useRef<Record<string, string>>({});
  const [versionIndice, setVersionIndice] = useState(0);
  const [showManualPanel, setShowManualPanel] = useState(false);
  const paginaManual = usePaginaManualVista('configuracion');
  const router = useRouter();

  const [demoActionName, setDemoActionName] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // Objetivo concreto del spotlight en la demo de Configuracion: en vez de
  // oscurecer y enfocar TODO el panel, enfocamos una sub-seccion concreta
  // (la primera de la pestana) y resaltamos ademas la pestana activa.
  const demoTargetRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onDemo = (e: Event) => {
      const action = (e as CustomEvent).detail?.action;
      if (action && action.startsWith('config-')) {
        const targetTab = action.replace('config-', '');
        setTab(targetTab);
        setDemoActionName(action);
      } else if (action === 'cerrar') {
        setDemoActionName(null);
      }
    };
    window.addEventListener('mecha-demo', onDemo);
    return () => window.removeEventListener('mecha-demo', onDemo);
  }, []);

  // Tras cambiar de pestana/accion, apunta el spotlight a la primera sub-seccion
  // real del contenido (no al panel entero) y la trae a la vista.
  //
  // Va en vigilancia CONTINUA, no en un reintento que se agota: la pestana se
  // vuelve a pintar sola (carga de datos, autoguardado) y el nodo apuntado se
  // queda huerfano. Antes, cuando eso pasaba, el foco se apagaba a mitad de paso
  // y ya no volvia nunca, porque ni la accion ni la pestana habian cambiado.
  useEffect(() => {
    if (demoActionName === null) { demoTargetRef.current = null; return; }
    let raf = 0;
    let ultimo = 0;
    let vacios = 0;
    const elegir = () => {
      const root = contentRef.current;
      // Una pestana puede decir QUE bloque quiere que enfoque el recorrido con
      // `data-demo-config`. Sin esto se cogia siempre la PRIMERA cabecera de
      // seccion del panel, y en varias pestanas esa primera seccion no es de lo
      // que habla el paso: en Servicios enfocaba "Lo que se suele anadir"
      // mientras la voz nombraba precios y tiempos de reposo, en Politicas
      // enfocaba la senal dinamica y en Cuenta, el nombre y el telefono.
      const preferido = root?.querySelector('[data-demo-config]') as HTMLElement | null;
      const sectionHeader = root?.querySelector('section > header, .section-header') as HTMLElement | null;
      const first = root?.firstElementChild as HTMLElement | null;
      // Un trozo CONCRETO y corto (la cabecera de la primera seccion: titulo +
      // descripcion), no la seccion entera: asi el foco cabe y se entiende.
      const target = preferido || sectionHeader || (first?.querySelector('header, h2') as HTMLElement | null) || first;
      if (target && target.getBoundingClientRect().height > 0) {
        if (demoTargetRef.current !== target) traerAlFoco(target);
        demoTargetRef.current = target;
        vacios = 0;
        return;
      }
      // Si en ~5 s no aparece nada que enfocar, nos quedamos con el panel.
      if (vacios++ > 34 && root) demoTargetRef.current = root;
    };
    const vigilar = (t: number) => {
      raf = requestAnimationFrame(vigilar);
      if (t - ultimo < 150) return;
      ultimo = t;
      const actual = demoTargetRef.current;
      if (actual && actual.isConnected && actual.getBoundingClientRect().height > 0) return;
      elegir();
    };
    elegir();
    raf = requestAnimationFrame(vigilar);
    return () => cancelAnimationFrame(raf);
  }, [demoActionName, tab]);

  // Buscador (1/3): al arrancar, recupera el indice de texto ya aprendido.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem('mecha-cfg-indice');
      if (raw) indiceTextoRef.current = JSON.parse(raw) || {};
    } catch { /* localStorage no disponible */ }
  }, []);

  // Buscador (2/3): cada vez que se ve una pestana, guarda su texto real en el
  // indice (incluido lo que carga async, via MutationObserver) para poder
  // encontrar CUALQUIER palabra de esa pestana, no solo sus conceptos.
  useEffect(() => {
    if (typeof window === 'undefined' || !tab) return;
    const root = contentRef.current;
    if (!root) return;
    let timer: ReturnType<typeof setTimeout>;
    const capturar = () => {
      const txt = (root.innerText || '').replace(/\s+/g, ' ').trim();
      if (txt.length > 20 && indiceTextoRef.current[tab] !== txt) {
        indiceTextoRef.current[tab] = txt;
        try { window.localStorage.setItem('mecha-cfg-indice', JSON.stringify(indiceTextoRef.current)); } catch { /* ignore */ }
        setVersionIndice((v) => v + 1);
      }
    };
    capturar();
    const obs = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(capturar, 180); });
    obs.observe(root, { childList: true, subtree: true, characterData: true });
    return () => { obs.disconnect(); clearTimeout(timer); };
  }, [tab]);

  // Buscador (3/3): subraya la palabra buscada DENTRO del contenido de la
  // pestana con la CSS Custom Highlight API (no toca el DOM -> no rompe React).
  // Si el navegador no la soporta, simplemente no resalta (sin errores). Un
  // observer re-aplica el resaltado cuando la pestana termina de cargar (async).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cssApi = (window as unknown as { CSS?: { highlights?: Map<string, unknown> } }).CSS;
    const HighlightCtor = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
    if (!cssApi?.highlights || !HighlightCtor) return;
    const term = terminoResaltado.trim();
    const root = contentRef.current;
    const aplicar = () => {
      cssApi.highlights!.delete('cfg-busqueda');
      if (!term || !contentRef.current) return;
      const lower = term.toLowerCase();
      const ranges: Range[] = [];
      const walker = document.createTreeWalker(contentRef.current, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const hay = (node.nodeValue || '').toLowerCase();
        let idx = hay.indexOf(lower);
        while (idx !== -1) {
          const r = document.createRange();
          r.setStart(node, idx);
          r.setEnd(node, idx + term.length);
          ranges.push(r);
          idx = hay.indexOf(lower, idx + term.length);
        }
        node = walker.nextNode();
      }
      if (ranges.length) cssApi.highlights!.set('cfg-busqueda', new HighlightCtor(...ranges));
    };
    aplicar();
    if (!term || !root) return () => { try { cssApi.highlights?.delete('cfg-busqueda'); } catch { /* ignore */ } };
    let timer: ReturnType<typeof setTimeout>;
    const obs = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(aplicar, 120); });
    obs.observe(root, { childList: true, subtree: true, characterData: true });
    return () => { obs.disconnect(); clearTimeout(timer); try { cssApi.highlights?.delete('cfg-busqueda'); } catch { /* ignore */ } };
  }, [tab, terminoResaltado]);

  useEffect(() => {
    if (!isMobile && tab === null) {
      setTab('general');
    }
  }, [isMobile, tab]);

  // Deep-link desde el onboarding: abrir directamente una pestana (?tab=servicios).
  // Una sola vez, para no reabrir la pestana si luego el usuario navega a otra.
  const searchParams = useLocalSearchParams<{ tab?: string }>();
  const tabParamHandled = useRef(false);
  useEffect(() => {
    const raw = searchParams?.tab;
    const t = Array.isArray(raw) ? raw[0] : raw;
    if (!tabParamHandled.current && t && TABS.some((x) => x.id === t)) {
      tabParamHandled.current = true;
      setTab(t);
    }
  }, [searchParams?.tab]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [soloPerfilProfesional, setSoloPerfilProfesional] = useState(false);
  const [profesionalUserId, setProfesionalUserId] = useState('');
  const [negocioId, setNegocioId] = useState('');
  const [userId, setUserId] = useState('');
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const isOwnerUser = roleOf(account) === 'propietario';

  // Config state (JSONB)
  const [config, setConfig] = useState<ConfigState>(DEFAULT_CONFIG);
  const [savedConfig, setSavedConfig] = useState<ConfigState>(DEFAULT_CONFIG);

  // Horarios state
  const [diasHorario, setDiasHorario] = useState<Record<number, DiaHorario>>(INITIAL_HORARIOS);
  const [savedDiasHorario, setSavedDiasHorario] = useState<Record<number, DiaHorario>>(INITIAL_HORARIOS);

  // Comisiones por profesional
  const [comisionesProf, setComisionesProf] = useState<Record<string, number>>({});
  const [savedComisionesProf, setSavedComisionesProf] = useState<Record<string, number>>({});

  // Services state
  const [services, setServicios] = useState<Servicio[]>([]);
  const [edit, setEdit] = useState<Servicio | null>(null);
  const [categorias, setCategorias] = useState<CategoriaServicio[]>([]);
  const [showCategoriasModal, setShowCategoriasModal] = useState(false);
  const [modalImportarTarifasOpen, setModalImportarTarifasOpen] = useState(false);
  const [modalTecnificarOpen, setModalTecnificarOpen] = useState(false);

  const recargarServicios = useCallback(async () => {
    if (!negocioId) return;
    const [{ data: srvData, error: srvErr }, { data: catData, error: catErr }] = await Promise.all([
      supabase.from('servicios').select('*').eq('negocio_id', negocioId).order('nombre'),
      supabase.from('categorias_servicio').select('*').eq('negocio_id', negocioId).eq('activo', true).order('orden'),
    ]);
    if (srvErr) reportarError(srvErr, { origen: 'app', tipo: 'operativo' });
    if (catErr) reportarError(catErr, { origen: 'app', tipo: 'operativo' });
    if (srvData) setServicios(srvData);
    if (catData) setCategorias(catData);
  }, [negocioId]);
  const [profesionales, setProfesionales] = useState<any[]>([]);
  const [profId, setProfId] = useState<string | null>(null);
  const [allOverrides, setAllOverrides] = useState<Override[]>([]);
  const [duracionesProf, setDuracionesProf] = useState<DuracionProf[]>([]);
  const [variantCounts, setVariantCounts] = useState<Record<string, number>>({});

  // Category pricing state: { serviceId: { categoria: precio } }
  const [catPricing, setCatPricing] = useState<Record<string, Record<string, number>>>({});

  // Bloqueo counts for Agenda tab summary
  const [bloqueoCounts, setBloqueoCounts] = useState<Record<string, number>>({});

  // --- INYECCIÓN IA: CONFIGURACIÓN ---
  const ayudaIA = useAyudaIA();
  
  const handleAnalizarConfiguracion = () => {
    // Basic analysis of missing pieces
    let completado = 0;
    let total = 0;
    
    // Check if critical items exist
    const tieneNegocio = config.nombre && config.nombre.trim() !== '';
    const tieneServicios = services.length > 0;
    const tieneProfesionales = profesionales.length > 0;
    
    if (tieneNegocio) completado++; total++;
    if (tieneServicios) completado++; total++;
    if (tieneProfesionales) completado++; total++;
    
    const prompt = `Analiza el estado de configuración de mi salón de belleza. 
    Estado actual:
    - Datos del negocio: ${tieneNegocio ? 'Completos' : 'Faltan'}
    - Servicios creados: ${services.length}
    - Profesionales activos: ${profesionales.length}
    - Reserva online: ${config.permitirMismoDia ? 'Activa el mismo día' : 'Requiere antelación'}
    - Avisos por WhatsApp: ${config.notifConfirmacionActiva || config.notifRecordatorioActiva ? 'Sí' : 'No'}
    
    Dame sugerencias prácticas para mejorar la configuración de mi salón para ahorrar tiempo (ej: activar avisos si están apagados, añadir servicios si faltan).
    FORMATO OBLIGATORIO (nada de párrafos de prosa corridos):
    - Titular corto en **negrita** (máximo 8 palabras) con el estado general de la configuración.
    - 2 a 4 viñetas, una por línea empezando por "- ", cada una con la sugerencia en **negrita** al principio.
    - Empieza cada viñeta con "OK" si ese punto ya está bien o "ATENCION" si falta configurarlo.`;

    ayudaIA.analizar(prompt, { config: { nombre: config.nombre, servicios: services.length, profesionales: profesionales.length } }).then(() => {
      registrarEventoIA({
        negocio_id: negocioId ?? '',
        usuario_id: userId ?? '',
        funcion_ia: 'auditoria_configuracion',
        entrada: { config: { nombre: config.nombre, servicios: services.length, profesionales: profesionales.length } },
        resultado: 'Completado',
        por_que: 'Solicitud manual de auditoría de configuración',
      });
    });
  };
  // -----------------------------------

  // Dirty tracking
  const dirty = useMemo(() => {
    return JSON.stringify(config) !== JSON.stringify(savedConfig)
      || JSON.stringify(diasHorario) !== JSON.stringify(savedDiasHorario)
      || JSON.stringify(comisionesProf) !== JSON.stringify(savedComisionesProf);
  }, [config, savedConfig, diasHorario, savedDiasHorario, comisionesProf, savedComisionesProf]);

  const currentTab = TABS.find(t => t.id === tab);
  // Buscador del menu de Configuracion: busca la palabra en el nombre de cada
  // pestana y en sus conceptos clave (TAB_KEYWORDS), y devuelve en que pestanas
  // aparece para el panel de resultados.
  const _qTab = normalizarBusqueda(buscarTab.trim());
  // versionIndice fuerza el recalculo cuando el indice de texto crece.
  void versionIndice;
  const resultadosBusqueda = _qTab
    ? TABS.map((t) => {
        const enNombre = normalizarBusqueda(t.label).includes(_qTab);
        const coincidencias = (TAB_KEYWORDS[t.id] || []).filter((k) => normalizarBusqueda(k).includes(_qTab));
        const texto = indiceTextoRef.current[t.id] || '';
        const enTexto = texto ? normalizarBusqueda(texto).includes(_qTab) : false;
        if (!enNombre && coincidencias.length === 0 && !enTexto) return null;
        const termino = enNombre ? t.label : (coincidencias[0] || extraerFragmento(texto, buscarTab.trim()));
        return { tab: t, enNombre, termino };
      }).filter((r): r is { tab: TabDef; enNombre: boolean; termino: string } => r !== null)
    : [];

  // ─── Load ──────────────────────────────────────────────────────────────
  useEffect(() => {
    async function cargar() {
      const profile = await getUserProfile();
      if (!profile?.negocio_id) { setLoading(false); return; }
      if (roleOf(profile) === 'profesional') {
        setProfesionalUserId(profile.id);
        setSoloPerfilProfesional(true);
        setLoading(false);
        return;
      }
      if (!canAccessConfig(profile)) { setAccessDenied(true); setLoading(false); return; }
      const nid = profile.negocio_id;
      setNegocioId(nid);
      setUserId(profile.id);
      setAccount({
        nombre: profile.nombre || '',
        apellido: profile.apellido || '',
        email: profile.email || '',
        role: profile.role || '',
        nombreNegocio: profile.nombre_negocio || '',
        negocioId: nid,
        telefono: profile.phone || '',
        creadoEn: profile.created_at || '',
      });

      const [
        resSrv,
        resProf,
        resCfg,
        resHorarios,
        resCat,
      ] = await Promise.all([
        supabase.from('servicios').select('*').eq('negocio_id', nid).order('nombre'),
        supabase.from('profesionales').select('id, nombre, color, categoria, comision_pct, activo').eq('negocio_id', nid).order('nombre'),
        supabase.from('negocio_config').select('config').eq('negocio_id', nid).maybeSingle(),
        supabase.from('negocio_horarios').select('*').eq('negocio_id', nid),
        supabase.from('categorias_servicio').select('*').eq('negocio_id', nid).eq('activo', true).order('orden'),
      ]);

      if (resSrv.error) reportarError(resSrv.error, { origen: 'app', tipo: 'operativo' });
      if (resProf.error) reportarError(resProf.error, { origen: 'app', tipo: 'operativo' });
      if (resCfg.error) reportarError(resCfg.error, { origen: 'app', tipo: 'operativo' });
      if (resHorarios.error) reportarError(resHorarios.error, { origen: 'app', tipo: 'operativo' });
      if (resCat.error) reportarError(resCat.error, { origen: 'app', tipo: 'operativo' });

      const srvData = resSrv.data;
      const profData = resProf.data;
      const cfgRow = resCfg.data;
      const horariosRows = resHorarios.data;
      const catData = resCat.data;

      setServicios(srvData ?? []);
      setCategorias(catData ?? []);
      setProfesionales(profData ?? []);

      // Config JSONB
      if (cfgRow?.config) {
        const merged = { ...DEFAULT_CONFIG, ...cfgRow.config };
        setConfig(merged);
        setSavedConfig(merged);
      } else {
        // Use profile info for defaults
        const initial = {
          ...DEFAULT_CONFIG,
          nombre: profile.nombre_negocio || '',
          email: profile.email || '',
          telefono: profile.phone || '',
        };
        setConfig(initial);
        setSavedConfig(initial);
      }

      // Horarios
      if (horariosRows && horariosRows.length > 0) {
        const map: Record<number, DiaHorario> = { ...INITIAL_HORARIOS };
        horariosRows.forEach((r: any) => {
          map[r.dia_semana] = {
            abierto: r.abierto,
            apertura: r.apertura || '09:00',
            cierre: r.cierre || '20:00',
            pausa_inicio: r.pausa_inicio || '',
            pausa_fin: r.pausa_fin || '',
          };
        });
        setDiasHorario(map);
        setSavedDiasHorario(map);
      }

      // Comisiones from profesionales.comision_pct
      const comMap: Record<string, number> = {};
      (profData ?? []).forEach((p: any) => {
        if (p.comision_pct != null) comMap[p.id] = p.comision_pct;
      });
      setComisionesProf(comMap);
      setSavedComisionesProf(comMap);

      // Overrides
      if (profData && profData.length > 0) {
        const { data: ovData } = await supabase
          .from('professional_service_overrides')
          .select('*')
          .in('professional_id', profData.map((p: any) => p.id));
        setAllOverrides(ovData ?? []);
      }

      // Duration overrides (duraciones_profesional)
      if (profData && profData.length > 0) {
        const { data: durData } = await supabase
          .from('duraciones_profesional')
          .select('*')
          .in('profesional_id', profData.map((p: any) => p.id));
        setDuracionesProf(durData ?? []);
      }

      // Bloqueo counts
      const { data: blqData } = await supabase
        .from('bloqueos_profesional')
        .select('tipo')
        .eq('negocio_id', nid)
        .gte('fin', new Date().toISOString());
      const counts: Record<string, number> = {};
      (blqData ?? []).forEach((b: any) => { counts[b.tipo] = (counts[b.tipo] || 0) + 1; });
      setBloqueoCounts(counts);

      // Variant counts per service
      if (srvData && srvData.length > 0) {
        const { data: varData } = await supabase
          .from('service_variants')
          .select('servicio_id')
          .eq('negocio_id', nid)
          .in('servicio_id', srvData.map((s: any) => s.id));
        const varCounts: Record<string, number> = {};
        (varData ?? []).forEach((v: any) => {
          varCounts[v.servicio_id] = (varCounts[v.servicio_id] || 0) + 1;
        });
        setVariantCounts(varCounts);
      }

      // Category pricing per service
      if (srvData && srvData.length > 0) {
        const { data: catData } = await supabase
          .from('service_category_pricing')
          .select('servicio_id, categoria, precio')
          .eq('negocio_id', nid)
          .in('servicio_id', srvData.map((s: any) => s.id));
        const catMap: Record<string, Record<string, number>> = {};
        (catData ?? []).forEach((row: any) => {
          if (!catMap[row.servicio_id]) catMap[row.servicio_id] = {};
          catMap[row.servicio_id][row.categoria] = row.precio;
        });
        setCatPricing(catMap);
      }

      setLoading(false);
    }
    cargar();
  }, []);

  // ─── Save handler ──────────────────────────────────────────────────────
  const handleSaveAll = useCallback(async () => {
    if (!negocioId || !dirty) return;
    setSaving(true);
    try {
      const promises: PromiseLike<any>[] = [];

      // 1. Config JSONB
      if (JSON.stringify(config) !== JSON.stringify(savedConfig)) {
        promises.push(
          supabase.from('negocio_config').upsert({
            negocio_id: negocioId,
            config,
            updated_at: new Date().toISOString(),
          }, { onConflict: 'negocio_id' })
        );
      }

      // 2. Horarios
      if (JSON.stringify(diasHorario) !== JSON.stringify(savedDiasHorario)) {
        const rows = Object.entries(diasHorario).map(([dia, d]) => ({
          negocio_id: negocioId,
          dia_semana: parseInt(dia),
          abierto: d.abierto,
          apertura: d.apertura || null,
          cierre: d.cierre || null,
          pausa_inicio: d.pausa_inicio || null,
          pausa_fin: d.pausa_fin || null,
        }));
        promises.push(
          supabase.from('negocio_horarios').upsert(rows, { onConflict: 'negocio_id,dia_semana' })
        );
      }

      // 3. Comisiones
      if (JSON.stringify(comisionesProf) !== JSON.stringify(savedComisionesProf)) {
        const allIds = new Set([...Object.keys(comisionesProf), ...Object.keys(savedComisionesProf)]);
        allIds.forEach(pid => {
          const newVal = comisionesProf[pid] ?? null;
          const oldVal = savedComisionesProf[pid] ?? null;
          if (newVal !== oldVal) {
            promises.push(
              supabase.from('profesionales').update({ comision_pct: newVal }).eq('id', pid)
            );
          }
        });
      }

      await Promise.all(promises);
      setSavedConfig({ ...config });
      setSavedDiasHorario({ ...diasHorario });
      setSavedComisionesProf({ ...comisionesProf });
    } catch (e: any) {
      alert(mensajeDeError(e, 'No se pudo guardar.'));
    }
    setSaving(false);
  }, [negocioId, dirty, config, savedConfig, diasHorario, savedDiasHorario, comisionesProf, savedComisionesProf]);

  const handleDiscard = useCallback(() => {
    setConfig({ ...savedConfig });
    setDiasHorario({ ...savedDiasHorario });
    setComisionesProf({ ...savedComisionesProf });
  }, [savedConfig, savedDiasHorario, savedComisionesProf]);

  // ─── Service CRUD handlers (preserved) ─────────────────────────────────
  const getOverride = (serviceId: string): Override | undefined =>
    profId ? allOverrides.find(o => o.professional_id === profId && o.service_id === serviceId) : undefined;

  const handleSaveService = async (service: Servicio) => {
    if (!negocioId) return;
    try {
      const payload: Record<string, any> = {
        nombre: service.nombre,
        precio: service.precio,
        duracion_activa_min: service.duracion_activa_min,
        categoria_id: service.categoria_id ?? null,
        duracion_espera_min: service.duracion_espera_min || 0,
        duracion_activa_extra_min: service.duracion_activa_extra_min || 0,
        min_antelacion_min: service.min_antelacion_min || 0,
        activo: service.activo !== false,
        reservable_online: service.reservable_online ?? false,
        prepago_requerido: service.prepago_requerido ?? false,
        prepago_porcentaje: service.prepago_porcentaje ?? null,
        prepago_cantidad_fija: service.prepago_cantidad_fija ?? null,
        cancelacion_horas: service.cancelacion_horas ?? null,
        categoria_minima: service.categoria_minima ?? null,
        foto_url: service.foto_url ?? null,
        recurso_tipo: service.recurso_tipo ?? null,
        recurso_fase: service.recurso_fase ?? 'final',
      };
      if (service.id) {
        const { error } = await supabase.from('servicios').update(payload).eq('id', service.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('servicios').insert({ ...payload, negocio_id: negocioId });
        if (error) throw error;
      }
      const { data, error: fetchError } = await supabase.from('servicios').select('*').eq('negocio_id', negocioId).order('nombre');
      if (fetchError) throw fetchError;
      setServicios(data ?? []);
      setEdit(null);
    } catch (error) {
      alert(mensajeDeError(error, 'No se pudo guardar el servicio.'));
    }
  };

  const handleMoveCategory = async (servicioId: string, categoriaId: string | null) => {
    try {
      const { error } = await supabase.from('servicios').update({ categoria_id: categoriaId }).eq('id', servicioId);
      if (error) throw error;
      setServicios(prev => prev.map(s => s.id === servicioId ? { ...s, categoria_id: categoriaId } : s));
    } catch (error) {
      alert(mensajeDeError(error, 'No se pudo mover el servicio.'));
    }
  };

  const handleDeleteService = async (id: string) => {
    const service = services.find(s => s.id === id);
    const nombre = service?.nombre || 'este servicio';
    const { count } = await supabase
      .from('citas')
      .select('id', { count: 'exact', head: true })
      .eq('servicio_id', id);
    if (count && count > 0) {
      const ok = window.confirm(
        `"${nombre}" se usa en ${count} cita${count === 1 ? '' : 's'}. ` +
        `No se puede eliminar sin borrar los datos historicos.\n\n` +
        `Se desactivara en su lugar (no aparecera al crear nuevas citas, pero las citas pasadas seguiran mostrando su nombre).\n\n` +
        `Continuar?`
      );
      if (!ok) return;
      try {
        const { error } = await supabase.from('servicios').update({ activo: false }).eq('id', id);
        if (error) throw error;
        setServicios(prev => prev.map(s => s.id === id ? { ...s, activo: false } : s));
        setEdit(null);
      } catch (e: any) {
        alert(mensajeDeError(e, 'No se pudo desactivar el servicio.'));
      }
      return;
    }
    const ok = window.confirm(`Eliminar "${nombre}"? Esta accion no se puede deshacer.`);
    if (!ok) return;
    try {
      const { error } = await supabase.from('servicios').delete().eq('id', id);
      if (error) throw error;
      setServicios(prev => prev.filter(s => s.id !== id));
      setEdit(null);
    } catch (e: any) {
      alert(mensajeDeError(e, 'No se pudo eliminar el servicio.'));
    }
  };

  const handleSaveOverride = async (serviceId: string, patch: Partial<Override>) => {
    if (!profId) return;
    try {
      const { data, error } = await supabase
        .from('professional_service_overrides')
        .upsert(
          { professional_id: profId, service_id: serviceId, ...patch },
          { onConflict: 'professional_id,service_id' }
        )
        .select()
        .single();
      if (error) throw error;
      setAllOverrides(prev => {
        const rest = prev.filter(o => !(o.professional_id === profId && o.service_id === serviceId));
        return [...rest, data];
      });
      setEdit(null);
    } catch (e: any) {
      if (e.message?.includes('foreign key')) {
        const { data } = await supabase.from('servicios').select('*').eq('negocio_id', negocioId).order('nombre');
        if (data) setServicios(data);
      } else {
        alert(mensajeDeError(e, 'No se pudo guardar.'));
      }
    }
  };

  const handleToggleServicio = async (s: Servicio) => {
    if (!s.id) return;
    const nuevoActivo = s.activo === false;
    try {
      await supabase.from('servicios').update({ activo: nuevoActivo }).eq('id', s.id);
      setServicios(prev => prev.map(x => x.id === s.id ? { ...x, activo: nuevoActivo } : x));
    } catch (e: any) {
      alert(mensajeDeError(e));
    }
  };

  const handleSaveCategoria = async (categoria: { id?: string; nombre: string; color: string; orden?: number; icono?: string }): Promise<CategoriaServicio | null> => {
    if (!negocioId) return null;
    try {
      if (categoria.id) {
        const { data, error } = await supabase
          .from('categorias_servicio')
          .update({ nombre: categoria.nombre, color: categoria.color, icono: categoria.icono })
          .eq('id', categoria.id)
          .select()
          .single();
        if (error) throw error;
        setCategorias(prev => prev.map(c => c.id === data.id ? data : c).sort((a, b) => a.orden - b.orden));
        return data;
      }
      const orden = categoria.orden ?? categorias.length;
      const { data, error } = await supabase
        .from('categorias_servicio')
        .insert({ negocio_id: negocioId, nombre: categoria.nombre, color: categoria.color, orden, icono: categoria.icono || 'general' })
        .select()
        .single();
      if (error) throw error;
      setCategorias(prev => [...prev, data].sort((a, b) => a.orden - b.orden));
      return data;
    } catch (e: any) {
      alert(mensajeDeError(e, 'No se pudo guardar la categoria.'));
      return null;
    }
  };

  const handleReorderCategorias = async (orderedIds: string[]) => {
    setCategorias(prev => {
      const byId = new Map(prev.map(c => [c.id, c]));
      return orderedIds.map((id, i) => ({ ...byId.get(id)!, orden: i }));
    });
    await Promise.all(orderedIds.map((id, i) => supabase.from('categorias_servicio').update({ orden: i }).eq('id', id)));
  };

  const handleDeleteCategoria = async (id: string) => {
    const categoria = categorias.find(c => c.id === id);
    const nombre = categoria?.nombre || 'esta categoria';
    const afectados = services.filter(s => s.categoria_id === id).length;
    const aviso = afectados > 0
      ? `"${nombre}" tiene ${afectados} servicio${afectados === 1 ? '' : 's'}. Si la eliminas, ${afectados === 1 ? 'quedara' : 'quedaran'} sin categoria. Continuar?`
      : `Eliminar "${nombre}"?`;
    if (!window.confirm(aviso)) return;
    try {
      const { error } = await supabase.from('categorias_servicio').delete().eq('id', id);
      if (error) throw error;
      setCategorias(prev => prev.filter(c => c.id !== id));
      setServicios(prev => prev.map(s => s.categoria_id === id ? { ...s, categoria_id: null } : s));
    } catch (e: any) {
      alert(mensajeDeError(e, 'No se pudo eliminar la categoria.'));
    }
  };

  const handleResetOverride = async (serviceId: string) => {
    if (!profId) return;
    try {
      await supabase
        .from('professional_service_overrides')
        .delete()
        .eq('professional_id', profId)
        .eq('service_id', serviceId);
      setAllOverrides(prev => prev.filter(o => !(o.professional_id === profId && o.service_id === serviceId)));
      setEdit(null);
    } catch (e: any) {
      alert(mensajeDeError(e, 'No se pudo restablecer.'));
    }
  };

  const handleSaveDurProf = async (serviceId: string, profIdArg: string, field: string, value: number) => {
    try {
      const existing = duracionesProf.find(d => d.servicio_id === serviceId && d.profesional_id === profIdArg);
      const service = services.find(s => s.id === serviceId);
      if (!service) throw new Error('Servicio no encontrado');

      if (existing) {
        const { error } = await supabase
          .from('duraciones_profesional')
          .update({ [field]: value })
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('duraciones_profesional')
          .insert({
            profesional_id: profIdArg,
            servicio_id: serviceId,
            duracion_activa_min: field === 'duracion_activa_min' ? value : (service.duracion_activa_min || 30),
            duracion_espera_min: field === 'duracion_espera_min' ? value : (service.duracion_espera_min || 0),
            duracion_activa_extra_min: field === 'duracion_activa_extra_min' ? value : (service.duracion_activa_extra_min || 0),
          });
        if (error) throw error;
      }

      // Reload durations
      const profIds = profesionales.map(p => p.id);
      if (profIds.length > 0) {
        const { data } = await supabase
          .from('duraciones_profesional')
          .select('*')
          .in('profesional_id', profIds);
        setDuracionesProf(data ?? []);
      }
    } catch (e: any) {
      alert(mensajeDeError(e, 'No se pudo guardar la duracion.'));
    }
  };

  const handleResetDurProf = async (serviceId: string, profIdArg: string) => {
    try {
      const existing = duracionesProf.find(d => d.servicio_id === serviceId && d.profesional_id === profIdArg);
      if (existing) {
        const { error } = await supabase
          .from('duraciones_profesional')
          .delete()
          .eq('id', existing.id);
        if (error) throw error;

        const profIds = profesionales.map(p => p.id);
        if (profIds.length > 0) {
          const { data } = await supabase
            .from('duraciones_profesional')
            .select('*')
            .in('profesional_id', profIds);
          setDuracionesProf(data ?? []);
        }
      }
    } catch (e: any) {
      alert(mensajeDeError(e, 'No se pudo restablecer.'));
    }
  };

  // ─── Config setter helpers ─────────────────────────────────────────────
  const setC = useCallback((key: keyof ConfigState, val: any) => {
    setConfig(prev => ({ ...prev, [key]: val }));
  }, []);

  // ─── Tamaño del texto (modo grande) ──────────────────────────────────────
  // Ajuste de lectura, no un dato del negocio: se aplica AL INSTANTE (el salon
  // ve el cambio sin guardar nada) y persiste por cuenta con la RPC atómica
  // set_negocio_config_key, al margen del flujo de "Guardar" de esta pantalla.
  // La primera pasada (carga de negocio_config) solo sincroniza este navegador
  // con lo que dice la cuenta; no debe disparar ninguna escritura.
  const tamanoTextoRef = useRef<TamanoTexto | null>(null);
  useEffect(() => {
    if (!esTamanoTexto(config.tamanoTexto)) return;
    // 'normal' (primeros dias del ajuste) es hoy 'pequeno'.
    const v = normalizarTamanoTexto(config.tamanoTexto);
    if (tamanoTextoRef.current === null) {
      tamanoTextoRef.current = v;
      sincronizarTamanoTexto(v);
      return;
    }
    if (v === tamanoTextoRef.current) return;
    tamanoTextoRef.current = v;
    guardarYAplicarTamanoTexto(v);
    // Ya queda persistido por la RPC: evitar que el banner de "cambios sin
    // guardar" acuse de este ajuste que en realidad ya esta guardado.
    setSavedConfig(prev => ({ ...prev, tamanoTexto: v }));
    if (negocioId) {
      // Solo el propietario puede escribir en negocio_config (RPC con ese
      // control): para el resto del equipo el ajuste queda aplicado en este
      // navegador, sin petar el registro de errores por algo que es esperable.
      supabase
        .rpc('set_negocio_config_key', {
          p_negocio_id: negocioId,
          p_clave: 'tamanoTexto',
          p_valor: v,
        })
        .then(({ error }: { error: any }) => {
          if (error) console.warn('tamanoTexto no guardado en la cuenta:', error.message);
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.tamanoTexto, negocioId]);

  const profSelData = profesionales.find(p => p.id === profId) ?? null;

  // ─── Render ────────────────────────────────────────────────────────────
  if (loading) return <PageLoader message="Cargando configuración..." />;

  if (soloPerfilProfesional) return <MiPerfilProfesional userId={profesionalUserId} />;

  if (accessDenied) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 'calc(100vh / var(--mecha-zoom, 1))', background: T.bg, color: T.textSecondary, flexDirection: 'column', gap: 8, fontFamily: 'Inter, sans-serif' }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: T.text }}>Acceso restringido</div>
      <div style={{ fontSize: 13 }}>Solo los administradores pueden acceder a la configuracion.</div>
    </div>
  );

  return (
    <div className="cfg-fields" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh / var(--mecha-zoom, 1))', background: T.bg, color: T.text, fontFamily: 'Inter, sans-serif' }}>
      {/* ── Topbar ──────────────────────────────────────────────────────── */}
      <header style={{
        padding: isMobile ? '12px 16px' : '18px 28px 16px',
        borderBottom: `1px solid ${T.border}`,
        background: T.bg,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 12, position: 'sticky', top: 0, zIndex: 20,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
          {isMobile && tab !== null && (
            <button
              className="m-btn-icon"
              onClick={() => setTab(null)}
              style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                width: 32, height: 32, borderRadius: 8, background: T.bgCard,
                border: `1px solid ${T.border}`, color: T.textSecondary, cursor: 'pointer',
                marginRight: 4, flexShrink: 0
              }}
            >
              <SettingsIcon name="chevron-back" size={16} color={T.textSecondary} />
            </button>
          )}
          <div style={{ minWidth: 0 }}>
            {!isMobile && currentTab ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, color: T.textTertiary, fontWeight: 600, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 4 }}>
                <span>Configuracion</span>
                <SettingsIcon name="chevR" size={9} />
                <span style={{ color: T.textSecondary }}>{currentTab.section}</span>
                <SettingsIcon name="chevR" size={9} />
                <span style={{ color: T.text }}>{currentTab.label}</span>
              </div>
            ) : (
              isMobile && !currentTab && (
                <div style={{ fontSize: 11, color: T.textTertiary, fontWeight: 600, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 2 }}>Configuración</div>
              )
            )}
            <h1 style={{ margin: 0, fontSize: isMobile ? 18 : 22, fontWeight: 700, letterSpacing: -0.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{currentTab ? currentTab.label : 'Ajustes'}</span>
              <button
                onClick={() => setShowManualPanel(true)}
                className="m-btn-icon"
                title="Manual de esta pagina"
                style={{ display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: 7, background: T.bgCard, border: `1px solid ${T.border}`, color: T.textSecondary, cursor: 'pointer', flexShrink: 0 }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
              </button>
              <AvisosBell mode="header" />
            </h1>
          </div>
        </div>

        {(!isMobile || tab !== null) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 6 : 10, flexShrink: 0 }}>
            {!isMobile && (dirty ? (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '5px 10px 5px 8px', borderRadius: 999,
                background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,.28)', color: T.warning,
                fontSize: 11.5, fontWeight: 600,
              }}>
                <span style={{ width: 6, height: 6, borderRadius: 999, background: T.warning, animation: 'pulseDot 1.4s ease-in-out infinite' }} />
                Cambios sin guardar
              </div>
            ) : (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '5px 10px', borderRadius: 999,
                background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,.22)', color: T.success,
                fontSize: 11.5, fontWeight: 600,
              }}>
                <SettingsIcon name="check" size={11} /> Todo guardado
              </div>
            ))}
            <Btn variant="ghost" size={isMobile ? 'sm' : 'md'} disabled={!dirty} onClick={handleDiscard}>
              {isMobile ? 'Descartar' : 'Descartar'}
            </Btn>
            <Btn variant="primary" size={isMobile ? 'sm' : 'md'} icon="check" disabled={!dirty || saving} onClick={handleSaveAll}>
              {saving ? '...' : (isMobile ? 'Guardar' : 'Guardar cambios')}
            </Btn>
          </div>
        )}
      </header>

      {/* ── Grid: tabs rail + content ──────────────────────────────────── */}
      <div style={{ position: 'relative', flex: 1, display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '232px 1fr', overflow: 'hidden' }}>
        {/* El aviso va absoluto y solo sobre la columna de contenido: en el flujo le
            robaba altura a la rejilla y el rail de pestanas se quedaba corto por abajo. */}
        {!paginaManual.loading && !paginaManual.visto && (
          <div style={{
            position: 'absolute', top: 0, left: isMobile ? 0 : 232, right: 0, zIndex: 25,
            padding: isMobile ? '12px 16px 0' : '16px 28px 0',
            pointerEvents: 'none',
          }}>
            <div style={{ pointerEvents: 'auto' }}>
              <AvisoPrimeraVisita
                content={manualConfiguracion}
                isMobile={isMobile}
                onVerManual={() => { paginaManual.marcarVisto(); setShowManualPanel(true); }}
                onCerrar={paginaManual.marcarVisto}
              />
            </div>
          </div>
        )}
        {/* Tabs rail */}
        <nav aria-label="Secciones de configuración" style={{
          display: (isMobile && tab !== null) ? 'none' : 'flex',
          borderRight: `1px solid ${T.border}`,
          padding: isMobile ? '12px 12px 32px' : '24px 14px',
          flexDirection: 'column', gap: 6,
          overflowY: 'auto', background: T.bgPanel,
        }}>
          <div style={{ marginBottom: 10, position: 'relative' }}>
            <input
              value={buscarTab}
              onChange={(e) => setBuscarTab(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && resultadosBusqueda[0]) { setTerminoResaltado(buscarTab.trim()); setTab(resultadosBusqueda[0].tab.id); setBuscarTab(''); } }}
              placeholder="Buscar ajuste…"
              style={{ width: '100%', boxSizing: 'border-box', padding: '8px 12px 8px 30px', borderRadius: 9, border: '1px solid rgba(40,30,24,0.14)', background: '#fffdfb', color: '#1c1814', fontSize: 12.5, outline: 'none' }}
            />
            <span style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: T.textTertiary, display: 'inline-flex', pointerEvents: 'none' }}>
              <SettingsIcon name="search" size={13} />
            </span>
          </div>
          {_qTab ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div style={{
                fontSize: 9.5, letterSpacing: 1.6, color: T.textTertiary, fontWeight: 700,
                textTransform: 'uppercase', padding: '4px 12px 8px',
              }}>
                {resultadosBusqueda.length > 0
                  ? `Aparece en ${resultadosBusqueda.length} ${resultadosBusqueda.length === 1 ? 'pestana' : 'pestanas'}`
                  : 'Sin resultados'}
              </div>
              {resultadosBusqueda.length === 0 && (
                <div style={{ fontSize: 12, color: T.textTertiary, padding: '2px 12px 8px', lineHeight: 1.5 }}>
                  No encontramos "{buscarTab.trim()}" en ninguna pestana. Prueba con otra palabra.
                </div>
              )}
              {resultadosBusqueda.map((r) => (
                <button
                  key={r.tab.id}
                  onClick={() => { setTerminoResaltado(buscarTab.trim()); setTab(r.tab.id); setBuscarTab(''); }}
                  onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = T.bgCardHi; }}
                  onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left',
                    padding: '8px 12px', borderRadius: 9, border: 'none', background: 'transparent',
                    color: T.text, cursor: 'pointer', transition: 'background .12s ease',
                  }}
                >
                  <span style={{ color: T.textSecondary, display: 'inline-flex', flexShrink: 0 }}>
                    <SettingsIcon name={r.tab.icon} size={15} />
                  </span>
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{resaltarCoincidencia(r.tab.label, buscarTab.trim())}</span>
                    {!r.enNombre && r.termino && (
                      <span style={{ fontSize: 11, color: T.textTertiary }}>coincide con {resaltarCoincidencia(r.termino, buscarTab.trim())}</span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            TAB_SECTIONS.map((sec, sIdx) => (
              <div key={sec.name}>
                <div style={{
                  fontSize: 9.5, letterSpacing: 1.6, color: T.textTertiary, fontWeight: 700,
                  textTransform: 'uppercase', padding: '8px 12px 4px',
                  marginTop: sIdx === 0 ? 0 : 14,
                }}>{sec.name}</div>
                {sec.items.map(t => (
                  <TabButton key={t.id} t={t} active={tab === t.id} demoActive={demoActionName !== null && tab === t.id} onClick={() => { setTab(t.id); setTerminoResaltado(''); }} />
                ))}
              </div>
            ))
          )}

          {/* Footer help card → abre la pagina de soporte */}
          <button
            onClick={() => setTab('soporte')}
            onMouseEnter={e => {
              (e.currentTarget as HTMLElement).style.borderColor = 'rgba(244,80,30,0.3)';
              (e.currentTarget as HTMLElement).style.transform = 'translateY(-1px)';
            }}
            onMouseLeave={e => {
              (e.currentTarget as HTMLElement).style.borderColor = T.border;
              (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
            }}
            style={{
              marginTop: 'auto', padding: 12, borderRadius: 12, width: '100%', textAlign: 'left',
              background: T.bgCard, border: `1px solid ${T.border}`, cursor: 'pointer',
              transition: 'border-color .15s ease, transform .15s ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <SettingsIcon name="info" size={13} color={T.primary} />
              <span style={{ fontSize: 11.5, fontWeight: 700, color: T.text }}>Centro de ayuda</span>
            </div>
            <div style={{ fontSize: 10.5, color: T.textTertiary, lineHeight: 1.55, marginBottom: 10 }}>
              Contacta con el equipo de Mecha y resuelve cualquier duda.
            </div>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 700, color: T.primaryHi }}>
              Ir a soporte
              <SettingsIcon name="chevR" size={10} color={T.primaryHi} />
            </span>
          </button>

          {/* Volver a la web publica (salir del software sin cerrar sesion).
              Solo en movil: en escritorio esta accion vive en el Sidebar. */}
          {isMobile && !IS_DEMO_MODE && (
            <button
              className="m-btn-secondary"
              onClick={() => { try { (window.top || window).location.href = '/'; } catch (e) { window.location.href = '/'; } }}
              style={{
                marginTop: 10, padding: '12px 14px', borderRadius: 12, width: '100%',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                background: T.bgCard, border: `1px solid ${T.border}`, color: T.textSecondary,
                fontSize: 13, fontWeight: 600, cursor: 'pointer',
              }}
            >
              <SettingsIcon name="chevron-back" size={14} color={T.textSecondary} />
              Volver a la web
            </button>
          )}
        </nav>

        {/* Content */}
        <div key={tab || 'none'} style={{ display: (isMobile && tab === null) ? 'none' : 'block', overflowY: 'auto', padding: isMobile ? '16px 16px 60px' : '24px 28px 60px' }}>
          <div ref={contentRef} style={{ maxWidth: 1080, margin: '0 auto' }}>
            
            {/* IA Helper */}
            {tab === 'general' && (
              <div style={{ marginBottom: 24 }}>
                <TarjetaAyudaIA
                  titulo="Auditoría de Configuración"
                  subtitulo="IA: Descubre qué te falta para sacar el máximo partido a Mecha"
                  estado={ayudaIA.estado}
                  onAnalizar={handleAnalizarConfiguracion}
                  onReintentar={ayudaIA.reintentar}
                  botonLabel="Auditar Configuración"
                  resumenDeterminista={
                    <div>
                      Tu negocio tiene <b>{services.length}</b> servicios y <b>{profesionales.length}</b> profesionales configurados.
                    </div>
                  }
                />
              </div>
            )}

            {tab === 'general' && (
              <>
                <button
                  className="m-btn-secondary"
                  onClick={() => router.push({ pathname: '/(tabs)', params: { onboarding: '1' } } as any)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 18, padding: '8px 12px', background: 'transparent', border: `1px solid ${T.border}`, borderRadius: 10, color: T.textSecondary, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
                >
                  Abrir guia de puesta en marcha
                  <span style={{ fontSize: 15, color: T.primary }}>{'→'}</span>
                </button>
                <TabGeneral config={config} setC={setC} />
              </>
            )}
            {tab === 'horarios' && (
              <>
                <TabHorarios
                  config={config} setC={setC}
                  diasHorario={diasHorario} setDiasHorario={setDiasHorario}
                />
                <CierresNegocioSection negocioId={negocioId} />
              </>
            )}
            {tab === 'servicios' && (
              <TabServicios
                services={services} profesionales={profesionales}
                profId={profId} setProfId={setProfId}
                allOverrides={allOverrides} getOverride={getOverride}
                duracionesProf={duracionesProf}
                profSelData={profSelData}
                variantCounts={variantCounts}
                catPricing={catPricing}
                categorias={categorias} isOwnerUser={isOwnerUser}
                onManageCategorias={() => setShowCategoriasModal(true)}
                onOpenImportarIA={() => setTab('migracion_magica')}
                onOpenTecnificarIA={() => setModalTecnificarOpen(true)}
                onEdit={setEdit} onToggle={handleToggleServicio}
                onMoveCategory={handleMoveCategory}
                onDelete={handleDeleteService} onSaveOverride={handleSaveOverride}
                onResetOverride={handleResetOverride}
                onSaveDurProf={handleSaveDurProf} onResetDurProf={handleResetDurProf}
              />
            )}
            {tab === 'servicios' && (
              <SugerenciasServicios negocioId={negocioId} services={services} />
            )}
            {tab === 'agenda' && (
              <TabAgenda config={config} setC={setC} bloqueoCounts={bloqueoCounts} />
            )}
            {tab === 'recursos' && (
              <TabRecursos negocioId={negocioId} />
            )}
            {tab === 'presupuestos' && (
              <TabPresupuestoConceptos negocioId={negocioId} />
            )}
            {tab === 'comisiones' && (
              <TabComisiones
                config={config} setC={setC}
                profesionales={profesionales}
                comisionesProf={comisionesProf} setComisionesProf={setComisionesProf}
              />
            )}
            {tab === 'plantillas' && (
              <TabPlantillas config={config} setC={setC} />
            )}
            {tab === 'migracion_magica' && (
              <TabMigracionMagica negocioId={negocioId} />
            )}
            {tab === 'voz' && (
              <TabVoz config={config} setC={setC} />
            )}
            {tab === 'notificaciones' && <TabNotificaciones config={config} setC={setC} />}
            {tab === 'pagos' && <TabPagos negocioId={negocioId} />}
            {tab === 'politicas' && <TabPoliticas config={config} setC={setC} negocioId={negocioId} />}
            {tab === 'reserva' && <TabReservaOnline negocioId={negocioId} defaultNombre={account?.nombreNegocio || config.nombre} defaultDireccion={config.direccion} defaultTelefono={config.telefono} />}
            {tab === 'recompensas' && <TabRecompensas negocioId={negocioId} />}
            {tab === 'referidos' && <TabReferidos />}
            {tab === 'accesos' && <TabAccesos negocioId={negocioId} currentUserId={userId} currentRole={account?.role ?? ''} />}
            {tab === 'cuenta' && <TabCuenta account={account} userId={userId} profCount={profesionales.length} />}
            {tab === 'soporte' && <TabSoporte account={account} />}
          </div>
        </div>
      </div>

      {/* ── Edit modal ─────────────────────────────────────────────────── */}
      {edit !== null && (
        <EditServiceModal
          service={edit}
          onClose={() => setEdit(null)}
          onSave={handleSaveService}
          onDelete={handleDeleteService}
          prof={profSelData}
          override={edit.id ? getOverride(edit.id) : undefined}
          onSaveOverride={handleSaveOverride}
          onResetOverride={handleResetOverride}
          negocioId={negocioId}
          categorias={categorias}
          onCreateCategoria={(input) => handleSaveCategoria(input)}
        />
      )}
      {showCategoriasModal && (
        <CategoriasModal
          categorias={categorias}
          services={services}
          onClose={() => setShowCategoriasModal(false)}
          onSave={handleSaveCategoria}
          onDelete={handleDeleteCategoria}
          onReorder={handleReorderCategorias}
        />
      )}
      <ModalImportarTarifasIA
        negocioId={negocioId}
        isOpen={modalImportarTarifasOpen}
        onClose={() => setModalImportarTarifasOpen(false)}
        onImportComplete={recargarServicios}
      />
      <ModalTecnificarCatalogo
        isOpen={modalTecnificarOpen}
        negocioId={negocioId}
        servicios={services}
        onClose={() => setModalTecnificarOpen(false)}
        onApplied={recargarServicios}
      />
      <DemoSpotlight
        targetRef={demoTargetRef}
        active={demoActionName !== null}
        padding={10}
        radius={16}
      />
      {showManualPanel && (
        <ManualPanel
          content={manualConfiguracion}
          isMobile={isMobile}
          onClose={() => setShowManualPanel(false)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tab button
// ---------------------------------------------------------------------------

function TabButton({ t, active, onClick, demoActive = false }: { t: TabDef; active: boolean; onClick: () => void; demoActive?: boolean }) {
  const [hov, setHov] = useState(false);
  return (
    <button type="button" aria-current={active ? 'page' : undefined} onClick={onClick}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        display: 'flex', alignItems: 'center', gap: 11,
        padding: '9px 12px', borderRadius: 10, position: 'relative',
        // En la demo, la pestana activa se eleva por encima del velo del
        // spotlight (z-index 1000) y se ilumina, para que se vea en que pagina
        // estamos mientras se enfoca la sub-seccion.
        ...(demoActive ? { zIndex: 1001, boxShadow: '0 0 0 2px rgba(244,80,30,0.9), 0 8px 28px rgba(244,80,30,0.45)' } : {}),
        background: demoActive ? '#ffffff' : (active ? T.primarySoft : (hov ? 'rgba(148,163,184,0.05)' : 'transparent')),
        border: `1px solid ${active ? 'rgba(244,80,30,0.25)' : 'transparent'}`,
        color: active ? T.text : T.textSecondary,
        fontSize: 13, fontWeight: active ? 600 : 500,
        cursor: 'pointer', transition: 'all .2s ease',
        transform: hov && !active ? 'translateX(4px)' : 'translateX(0)',
        textAlign: 'left', width: '100%',
      }}>
      <span style={{ color: active ? T.primaryHi : T.textTertiary, display: 'inline-flex' }}>
        <SettingsIcon name={t.icon} size={15} />
      </span>
      <span style={{ flex: 1 }}>{t.label}</span>
      {t.soon && (
        <span style={{
          width: 6, height: 6, borderRadius: 999, background: T.warning, flexShrink: 0,
          boxShadow: `0 0 6px ${T.warning}`,
        }} />
      )}
      {active && (
        <span style={{
          position: 'absolute', left: -14, top: '50%', transform: 'translateY(-50%)',
          width: 3, height: 16, borderRadius: '0 3px 3px 0', background: T.primary,
        }} />
      )}
    </button>
  );
}

// ===========================================================================
// Tab: General
// ===========================================================================

function TabGeneral({ config, setC }: { config: ConfigState; setC: (k: keyof ConfigState, v: any) => void }) {
  return (
    <>
      <Section title="Datos del negocio" desc="Informacion publica del salon. Aparece en recordatorios, facturas y la futura pagina de reserva online.">
        <FieldRow label="Nombre del salon" hint="Como se muestra a clientes y en notificaciones.">
          <STextInput value={config.nombre} onChange={v => setC('nombre', v)} width={340} />
        </FieldRow>
        <FieldRow label="Direccion" hint="Calle, numero, codigo postal y ciudad.">
          <STextInput value={config.direccion} onChange={v => setC('direccion', v)} width={420} leadingIcon="map" />
        </FieldRow>
        <FieldRow label="Telefono" hint="Numero publico de contacto.">
          <div style={{ width: 240 }}><PhoneInput compact value={config.telefono} onChange={(e164) => setC('telefono', e164)} /></div>
        </FieldRow>
        <FieldRow label="Email del salon" hint="Direccion para confirmaciones y respuestas de clientes.">
          <STextInput value={config.email} onChange={v => setC('email', v)} width={340} leadingIcon="mail" type="email" />
        </FieldRow>
        <FieldRow label="Moneda" hint="Se usa en todos los precios, comisiones e informes.">
          <SSelect width={180} value={config.moneda} onChange={v => setC('moneda', v)} options={[
            { value: 'EUR', label: 'EUR -- Euro' },
            { value: 'GBP', label: 'GBP -- Libra' },
            { value: 'USD', label: 'USD -- Dolar' },
            { value: 'MXN', label: 'MXN -- Peso mexicano' },
          ]} />
        </FieldRow>
        <FieldRow label="Zona horaria" hint="Define cuando se cierra el dia y cuando se envian recordatorios.">
          <SSelect width={280} value={config.timezone} onChange={v => setC('timezone', v)} options={[
            { value: 'Europe/Madrid', label: 'Europe/Madrid (UTC+1)' },
            { value: 'Europe/London', label: 'Europe/London (UTC)' },
            { value: 'Europe/Lisbon', label: 'Europe/Lisbon (UTC)' },
            { value: 'America/Mexico_City', label: 'America/Mexico_City (UTC-6)' },
          ]} />
        </FieldRow>
      </Section>

      <Section title="Identidad visual" desc="El logo aparece en la barra lateral, en la cabecera de los recordatorios y en la pagina publica de reserva.">
        <FieldRow label="Logo" hint="PNG o SVG. Fondo transparente recomendado. Max. 2 MB.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{
              width: 72, height: 72, borderRadius: 14,
              background: `linear-gradient(135deg, ${T.primaryHi}, ${T.primary})`,
              display: 'grid', placeItems: 'center',
              boxShadow: '0 8px 28px rgba(244,80,30,.35)', color: '#fff',
            }}>
              <SettingsIcon name="scissors" size={28} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Btn icon="upload" variant="soft" size="sm">Subir nuevo logo</Btn>
              <div style={{ fontSize: 11, color: T.textTertiary }}>Recomendado 512 x 512 px</div>
            </div>
          </div>
        </FieldRow>
        <FieldRow label="Color de marca" hint="Acento usado en botones primarios y estados activos.">
          <div style={{ display: 'flex', gap: 8 }}>
            {[
              { v: '#f4501e', name: 'Indigo' },
              { v: '#c0260a', name: 'Violeta' },
              { v: '#ec4899', name: 'Rosa' },
              { v: '#06b6d4', name: 'Cian' },
              { v: '#10b981', name: 'Verde' },
              { v: '#f59e0b', name: 'Ambar' },
            ].map(c => {
              const active = config.brandColor === c.v;
              return (
                <button key={c.v} title={c.name} onClick={() => setC('brandColor', c.v)}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = 'scale(1.15)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(0)'; }}
                  style={{
                    width: 34, height: 34, borderRadius: 10,
                    background: c.v, border: `2px solid ${active ? '#fff' : 'transparent'}`,
                    cursor: 'pointer', position: 'relative', transition: 'transform .15s',
                    boxShadow: active ? `0 0 0 2px ${T.bg}, 0 0 0 4px ${c.v}80` : 'none',
                    display: 'grid', placeItems: 'center',
                  }}>
                  {active && <SettingsIcon name="check" size={14} color="#fff" />}
                </button>
              );
            })}
          </div>
        </FieldRow>
        <FieldRow label="Tema de la app" hint="El modo claro esta en desarrollo y se activara pronto.">
          <Segmented value={config.theme} onChange={v => setC('theme', v)} options={[
            { value: 'dark', label: 'Oscuro' },
            { value: 'light', label: 'Claro - proximamente' },
          ]} />
        </FieldRow>
        <FieldRow label="Tamaño del texto" hint="Pequeño es el modo más eficiente: cabe más información por pantalla (agenda, listas) a cambio de letras más pequeñas. Mediano (+8%), Grande (+15%) y Gigante (+30%) agrandan todo el software para leer mejor. Se aplica al instante y se guarda en la cuenta.">
          <Segmented value={normalizarTamanoTexto(config.tamanoTexto)} onChange={v => setC('tamanoTexto', v)} options={[
            { value: 'pequeno', label: 'Pequeño' },
            { value: 'mediano', label: 'Mediano' },
            { value: 'grande', label: 'Grande' },
            { value: 'gigante', label: 'Gigante' },
          ]} />
        </FieldRow>
      </Section>

    </>
  );
}

// ===========================================================================
// Read-only value pill (cuenta)
// ===========================================================================

function ReadValue({ children, mono, width }: { children: ReactNode; mono?: boolean; width?: number | string }) {
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', minHeight: 36,
      width: width ?? 'auto', minWidth: 200, maxWidth: '100%',
      padding: '0 12px', borderRadius: 9,
      background: T.bg, border: `1px solid ${T.border}`,
      color: T.text, fontSize: 13, fontWeight: 600,
      fontFamily: mono ? "'JetBrains Mono', monospace" : 'inherit',
      letterSpacing: mono ? 0.2 : 0,
      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
    }}>
      {children}
    </div>
  );
}

// ===========================================================================
// Tab: Invita y gana — red de referidos del cliente (codigo, enlace, arbol)
// ===========================================================================

interface ReferralRow { nivel: number; nombre_negocio: string; created_at: string; plan: string; paga: boolean }

function TabReferidos() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<any>(null);
  const [tree, setTree] = useState<ReferralRow[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancel = false;
    (async () => {
      const [s, t] = await Promise.all([
        supabase.rpc('get_my_referral_stats'),
        supabase.rpc('get_my_referrals'),
      ]);
      if (cancel) return;
      setStats(s.data || null);
      setTree(Array.isArray(t.data) ? (t.data as ReferralRow[]) : []);
      setLoading(false);
    })();
    return () => { cancel = true; };
  }, []);

  const codigo: string = stats?.codigo || '';
  const pct = Number(stats?.descuento_pct || 0);
  const aplicado = stats?.descuento_aplicado === true;
  const total = Number(stats?.total || 0);
  const pagando = Number(stats?.pagando || 0);
  // Por encima del tope el descuento ya no puede subir: lo que entra a partir
  // de ahi se paga en meses gratis (ver migrations/referidos-tope-30-y-meses-gratis.sql).
  const tope = Number(stats?.descuento_tope || 30);
  const mesesPend = Number(stats?.meses_pendientes || 0);
  const alTope = pct >= tope;
  const link = codigo && typeof window !== 'undefined'
    ? `${window.location.origin}/demo.html?share=1&ref=${codigo}`
    : '';

  const copy = (text: string) => {
    if (!text) return;
    try { navigator.clipboard?.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* sin clipboard */ }
  };

  return (
    <>
      <Section
        title="Invita y gana"
        desc={`Comparte tu enlace con otros salones. Por cada uno que entra contigo y paga su plan tu cuota baja un 10%, un 4% por los que traigan ellos y un 2% por el tercer nivel, hasta un maximo del ${tope}%. Cuando llegas al tope, cada salon nuevo te da un mes gratis en vez de mas descuento. Quien entra con tu enlace se lleva su 15% de bienvenida y la configuracion hecha.`}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
          <StatBox label="Tu descuento" value={`-${pct}%`} sub={pct > 0 ? (alTope ? `el maximo (${tope}%)` : (aplicado ? 'activo en tu plan' : 'acumulado en tu plan')) : 'aun sin descuento'} accent={pct > 0 ? T.success : undefined} />
          <StatBox label="Meses gratis" value={String(mesesPend)} sub={mesesPend > 0 ? 'pendientes de aplicar' : (alTope ? 'el siguiente que entre' : `al llegar al ${tope}%`)} accent={mesesPend > 0 ? T.success : undefined} />
          <StatBox label="Salones en tu red" value={String(total)} sub={total === 1 ? '1 invitado' : `${total} invitados`} />
          <StatBox label="Con plan activo" value={String(pagando)} sub="los que ya pagan" accent={pagando > 0 ? T.success : undefined} />
        </div>
        <FieldRow label="Tu enlace de referido" hint="Quien entra con el ve la demo y, al crear su cuenta, queda enganchado a la tuya.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <ReadValue mono width={360}>{link || (loading ? 'Cargando...' : '--')}</ReadValue>
            <IconBtn icon={copied ? 'check' : 'copy'} tone={copied ? 'primary' : 'neutral'} onClick={() => copy(link)} title="Copiar enlace" />
            {copied && <span style={{ fontSize: 11, fontWeight: 600, color: T.primaryHi }}>Copiado</span>}
          </div>
        </FieldRow>
        <FieldRow label="Tu codigo" hint="El identificador unico de tu enlace de referido.">
          <ReadValue mono>{codigo || (loading ? '...' : '--')}</ReadValue>
        </FieldRow>
      </Section>

      <Section title="Tu red" desc="Los salones que han entrado con tu enlace, por niveles. El descuento se activa cuando empiezan a pagar su plan.">
        {loading ? (
          <div style={{ fontSize: 13, color: T.textTertiary, padding: '8px 0' }}>Cargando tu red...</div>
        ) : tree.length === 0 ? (
          <div style={{ fontSize: 13, color: T.textTertiary, padding: '8px 0' }}>
            Aun no ha entrado nadie con tu enlace. Comparte el enlace de arriba para empezar a ganar descuento.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {tree.map((r, i) => {
              // Degradado de profundidad legible sobre el fondo crema del software.
              const dot = r.nivel === 1 ? '#f4501e' : (r.nivel === 2 ? '#f0853f' : '#d99a3f');
              const ring = r.nivel === 1 ? 'rgba(244,80,30,0.16)' : 'rgba(240,133,63,0.14)';
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '10px 12px', background: T.bg, border: `1px solid ${T.border}`, borderRadius: 10 }}>
                  <span style={{ width: 9, height: 9, borderRadius: 999, background: dot, flexShrink: 0, boxShadow: `0 0 0 3px ${ring}` }} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.nombre_negocio}</div>
                    <div style={{ fontSize: 11.5, color: T.textTertiary }}>{r.nivel === 1 ? 'Directo' : `Nivel ${r.nivel}`} · {new Date(r.created_at).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}</div>
                  </div>
                  <Badge tone={r.paga ? 'success' : 'neutral'}>{r.paga ? 'Plan activo' : 'Demo / gratis'}</Badge>
                </div>
              );
            })}
          </div>
        )}
      </Section>
    </>
  );
}

// ===========================================================================
// Tab: Cuenta — informacion real de la cuenta + plan
// ===========================================================================

interface CuentaMiembro { id: string; nombre: string; apellido?: string; email: string; role: string }

const ACCESO_ROLE_OPTIONS = [
  { value: 'owner', label: 'Propietario' },
  { value: 'admin', label: 'Direccion' },
  { value: 'recepcion', label: 'Recepcion' },
  { value: 'employee', label: 'Profesional' },
];

const ACCESO_ERROR_MSG: Record<string, string> = {
  not_authorized: 'No tienes permiso para cambiar roles.',
  owner_change_requires_owner: 'Solo un Propietario puede asignar o retirar el rol Propietario.',
  last_owner: 'Debe quedar al menos un Propietario en el negocio.',
  cross_tenant: 'Esa cuenta no pertenece a tu negocio.',
  invalid_role: 'Rol no valido.',
  target_not_found: 'No se encontro la cuenta.',
};

// Roles que se pueden invitar. Propietario no se crea: se asciende despues.
const ACCESO_ROLES_INVITABLES = [
  { value: 'employee', label: 'Profesional' },
  { value: 'recepcion', label: 'Recepcion' },
  { value: 'admin', label: 'Direccion' },
];

const ROL_QUE_HACE: Record<string, string> = {
  owner: 'Manda en todo: plan, datos y accesos.',
  admin: 'Todo menos el plan y el borrado de datos.',
  recepcion: 'Agenda completa y clientes; no toca configuracion.',
  employee: 'Su agenda y sus fichas de cliente.',
};

// ===========================================================================
// Tab: Accesos y roles — quien puede entrar al software y con que permisos
// ===========================================================================
//
// Aqui se ve el ecosistema completo de una cuenta: el salon lo paga el
// Propietario y cada trabajador entra con SU correo dentro de ese mismo salon.
// Lo que esta pantalla tiene que dejar claro, porque antes no lo hacia:
//   - si una persona ya puede entrar o su invitacion sigue pendiente,
//   - si tiene ficha en la agenda o solo cuenta (o al reves),
//   - y como arreglarlo sin salir de aqui (reenviar, retirar, crear ficha).
function TabAccesos({ negocioId, currentUserId, currentRole }: { negocioId: string; currentUserId: string; currentRole: string }) {
  const { isMobile } = useResponsive();
  const [cuentas, setCuentas] = useState<CuentaEquipo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [formEmail, setFormEmail] = useState('');
  const [formNombre, setFormNombre] = useState('');
  const [formRol, setFormRol] = useState('employee');
  const [formFicha, setFormFicha] = useState(true);
  const [creando, setCreando] = useState(false);
  const [formError, setFormError] = useState('');
  const [creada, setCreada] = useState<{ email: string; aviso?: string | null } | null>(null);

  const isOwner = currentRole === 'owner';

  // Modo de acceso del salón (lo enciende el equipo de Mecha desde su panel) y
  // PIN del propietario, que es lo que protege la caja y los informes cuando
  // todo el salón entra con el mismo correo.
  const [modoAcceso, setModoAcceso] = useState<'individual' | 'compartido'>('individual');
  const [tienePin, setTienePin] = useState(false);
  const [pin, setPin] = useState('');
  const [guardandoPin, setGuardandoPin] = useState(false);
  const [pinMsg, setPinMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // ¿Puede este salón dar de alta otra cuenta ahora mismo? Lo contesta el
  // servidor (mi_alta_de_acceso), que aplica exactamente la misma regla que la
  // edge al invitar. Sin esto, la pantalla ofrecía un botón que el servidor
  // rechaza — que es la peor forma de comunicar una regla.
  const [alta, setAlta] = useState<AltaDeAcceso | null>(null);
  const [modoMsg, setModoMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const recargarAlta = useCallback(async () => {
    setAlta(await consultarAltaDeAcceso());
  }, []);

  useEffect(() => {
    let vivo = true;
    supabase.rpc('acceso_salon_estado').then(({ data }) => {
      if (!vivo || !data) return;
      const d = data as { modo?: string; tiene_pin?: boolean };
      setModoAcceso(d.modo === 'compartido' ? 'compartido' : 'individual');
      setTienePin(d.tiene_pin === true);
    });
    void recargarAlta();
    return () => { vivo = false; };
  }, [recargarAlta]);

  async function guardarPin() {
    setGuardandoPin(true);
    setPinMsg(null);
    const { error } = await supabase.rpc('set_pin_propietario', { p_pin: pin });
    setGuardandoPin(false);
    if (error) {
      const clave = (error.message || '').match(/[a-z_]+/)?.[0] ?? '';
      const textos: Record<string, string> = {
        pin_no_valido: 'El PIN tiene que ser de 4 a 8 dígitos.',
        solo_propietario: 'Solo el Propietario puede poner el PIN.',
        demo_no_permitido: 'En la demo no se puede poner PIN.',
        sin_negocio: 'Tu cuenta no tiene un salón asignado.',
      };
      setPinMsg({ ok: false, text: textos[clave] ?? 'No se pudo guardar el PIN.' });
      return;
    }
    setTienePin(true);
    setPin('');
    setPinMsg({ ok: true, text: 'PIN guardado. Ya protege lo del propietario.' });
  }

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const { cuentas: filas, error } = await cargarCuentasEquipo();
    if (error) setLoadError(error);
    setCuentas(filas);
    setLoading(false);
  }, []);

  useEffect(() => { if (negocioId) load(); }, [negocioId, load]);

  // Direccion (admin) no puede asignar Propietario; la opcion se mantiene solo
  // para mostrar correctamente el rol de una cuenta que ya lo es.
  const optionsFor = (targetRole: string) =>
    isOwner || targetRole === 'owner'
      ? ACCESO_ROLE_OPTIONS
      : ACCESO_ROLE_OPTIONS.filter(o => o.value !== 'owner');

  async function cambiarRol(id: string, nuevoRol: string) {
    const target = cuentas.find(x => x.id === id);
    const totalOwners = cuentas.filter(x => x.role === 'owner').length;
    if (target?.role === 'owner' && nuevoRol !== 'owner' && totalOwners <= 1) {
      setMsg({ id, text: 'Tu salón debe tener al menos un Propietario. No se puede cambiar el rol del único propietario.', ok: false });
      return;
    }

    setSavingId(id);
    setMsg(null);
    const { error } = await supabase.rpc('set_member_role', { target_user_id: id, new_role: nuevoRol });
    setSavingId(null);
    if (error) {
      const key = (error.message || '').match(/[a-z_]+/)?.[0] ?? '';
      setMsg({ id, text: ACCESO_ERROR_MSG[key] ?? 'No se pudo cambiar el rol.', ok: false });
      return;
    }
    setCuentas(prev => prev.map(c => (c.id === id ? { ...c, role: nuevoRol } : c)));
    setMsg({ id, text: 'Rol actualizado.', ok: true });
  }

  async function reenviar(id: string) {
    setSavingId(id);
    setMsg(null);
    const { ok, error } = await reenviarInvitacion(id);
    setSavingId(null);
    setMsg({ id, text: ok ? 'Correo reenviado. Que revise su bandeja (y el spam).' : (error ?? ''), ok });
  }

  async function retirar(c: CuentaEquipo) {
    const quien = `${c.nombre ?? ''} ${c.apellido ?? ''}`.trim() || c.email;
    const aviso = c.profesional_id
      ? `Retirar el acceso de ${quien}?\n\nDejara de poder entrar al software. Su ficha en la agenda y su historial de citas se quedan como estan.`
      : `Retirar el acceso de ${quien}?\n\nDejara de poder entrar al software.`;
    if (typeof window !== 'undefined' && !window.confirm(aviso)) return;
    setSavingId(c.id);
    setMsg(null);
    const { ok, error } = await revocarAcceso(c.id);
    setSavingId(null);
    if (!ok) { setMsg({ id: c.id, text: error ?? '', ok: false }); return; }
    setCuentas(prev => prev.filter(x => x.id !== c.id));
    // Retirar accesos es justamente como un salón deja de tener cuentas
    // individuales sueltas y puede pasar a correo único: hay que releerlo.
    void recargarAlta();
  }

  async function crearAcceso() {
    setFormError('');
    setCreada(null);
    const email = formEmail.trim().toLowerCase();
    const nombre = formNombre.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setFormError('Ese correo no es válido.'); return; }
    if (!nombre) { setFormError('Indica el nombre de la persona.'); return; }
    setCreando(true);
    const { ok, error, data } = await invitarAcceso({
      email,
      nombre,
      rol: formRol as RolInvitable,
      crearFicha: formRol === 'employee' && formFicha,
    });
    setCreando(false);
    if (!ok) { setFormError(error ?? ''); return; }
    setCreada({ email, aviso: avisoDeAcceso(data) });
    setFormEmail(''); setFormNombre(''); setFormRol('employee'); setFormFicha(true);
    load();
    // Una cuenta más: puede que con esta se haya llegado al tope.
    void recargarAlta();
  }

  const pendientes = cuentas.filter(c => c.estado === 'pendiente' && !IS_DEMO_MODE).length;
  const sinFicha = cuentas.filter(c => c.role === 'employee' && !c.profesional_id).length;

  return (
    <Section
      title="Accesos y roles"
      desc="Cada persona de tu equipo entra con SU correo, dentro de tu salón. Tú decides qué ve cada una: Profesional ve lo suyo, Recepción lleva la agenda y los clientes, Dirección accede además a configuración e informes, y Propietario lo controla todo."
      action={
        // El botón solo aparece si el servidor dice que sí. Ofrecerlo y que
        // luego falle es la peor forma de explicar una regla.
        alta && !alta.ok ? null : (
          <Btn variant="primary" size="sm" onClick={() => { setShowForm(v => !v); setCreada(null); setFormError(''); }}>
            {showForm ? 'Cancelar' : 'Invitar a alguien'}
          </Btn>
        )
      }
    >
      {/* Selector de modo de acceso al salón */}
      {isOwner && (
        <div style={{
          marginBottom: 16, padding: 16, borderRadius: 14,
          background: T.bg, border: `1px solid ${T.border}`,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 800, color: T.text }}>Modo de acceso al salón</div>
              <div style={{ fontSize: 12.5, color: T.textSec, marginTop: 2 }}>
                Elige cómo inicia sesión tu equipo en el software.
              </div>
            </div>
            <Segmented
              value={modoAcceso}
              onChange={async (nuevoModo: 'individual' | 'compartido') => {
                if (nuevoModo === modoAcceso) return;
                setModoMsg(null);
                const { error } = await supabase.rpc('set_acceso_salon_modo', { p_modo: nuevoModo });
                if (error) {
                  // El servidor se niega a encender el correo único si el salón
                  // tiene cuentas individuales vivas, y dice CUÁNTAS: es la
                  // información que hace falta para poder arreglarlo.
                  const cuantas = (error.message || '').match(/hay_cuentas_individuales:(\d+)/)?.[1];
                  setModoMsg({
                    ok: false,
                    text: cuantas
                      ? `No se puede pasar a correo único: este salón tiene ${cuantas} cuentas de acceso. ` +
                        'Con las dos formas de entrar a la vez, lo que puede hacer cada persona depende de por dónde entre. ' +
                        'Retira abajo los accesos que sobren (su ficha y su historial de citas se quedan) y vuelve a intentarlo.'
                      : 'No se pudo cambiar el modo de acceso. Inténtalo de nuevo.',
                  });
                  return;
                }
                setModoAcceso(nuevoModo);
                setModoMsg({
                  ok: true,
                  text: nuevoModo === 'compartido'
                    ? 'Listo. Al abrir Mecha se preguntará quién eres. Pon el PIN aquí abajo antes de dejar la tablet en el mostrador.'
                    : 'Listo. Ahora cada persona entra con su propio correo.',
                });
                void recargarAlta();
              }}
              options={[
                { value: 'individual', label: 'Cada uno con su correo' },
                { value: 'compartido', label: 'Correo único + PIN' },
              ]}
            />
          </div>
          <div style={{ fontSize: 12, color: T.textTertiary, lineHeight: 1.45 }}>
            {modoAcceso === 'individual'
              ? 'Recomendado para la mayoría de salones: cada profesional entra con su correo y contraseña en su móvil.'
              : 'Ideal para tablets en el mostrador del salón: se entra con el correo del propietario y se selecciona la ficha de cada empleado al empezar.'}
          </div>
          {modoMsg && (
            <div style={{
              marginTop: 10, padding: '9px 11px', borderRadius: 10, fontSize: 12.5, lineHeight: 1.5,
              background: modoMsg.ok ? 'rgba(15,157,107,0.10)' : 'rgba(239,68,68,0.10)',
              border: `1px solid ${modoMsg.ok ? 'rgba(15,157,107,0.30)' : 'rgba(239,68,68,0.30)'}`,
              color: T.text,
            }}>
              {modoMsg.text}
            </div>
          )}
        </div>
      )}

      {/* Salón que entra con un solo correo: aquí el jefe pone el PIN que
          separa lo suyo (caja, informes, configuración) del resto del equipo. */}
      {modoAcceso === 'compartido' && (
        <div style={{ marginBottom: 14, padding: 14, background: 'rgba(244,80,30,0.06)', border: '1px solid rgba(244,80,30,0.22)', borderRadius: 12 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: T.text, marginBottom: 4 }}>
            Este salón entra con un solo correo
          </div>
          <div style={{ fontSize: 12.5, color: T.textSec, lineHeight: 1.55, marginBottom: 10 }}>
            Al abrir Mecha, la pantalla pregunta quién eres y se elige de la lista del equipo. Elegir
            Propietario o Dirección pide este PIN, así que ponlo tú y no lo compartas: es lo único que
            separa tu caja y tus informes del resto.
            {!tienePin && <b style={{ color: T.danger }}> Todavía no lo has puesto: ahora mismo cualquiera puede entrar como propietario.</b>}
          </div>
          {isOwner ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <STextInput
                value={pin}
                onChange={(v: string) => setPin(v.replace(/\D/g, '').slice(0, 8))}
                placeholder={tienePin ? 'Cambiar el PIN (4-8 dígitos)' : 'PIN nuevo (4-8 dígitos)'}
              />
              <Btn variant="primary" size="sm" onClick={guardarPin} disabled={pin.length < 4 || guardandoPin}>
                {guardandoPin ? 'Guardando…' : tienePin ? 'Cambiar PIN' : 'Poner PIN'}
              </Btn>
              {pinMsg && (
                <span style={{ fontSize: 12, color: pinMsg.ok ? T.success : T.danger }}>{pinMsg.text}</span>
              )}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: T.textTertiary }}>Solo el Propietario puede cambiar el PIN.</div>
          )}
        </div>
      )}

      {/* Por qué no se puede invitar. El texto lo escribe el servidor
          (evaluar_alta_de_acceso) para que diga lo mismo aquí, en Equipo y en
          la respuesta de la edge, y para que explique cómo se arregla. */}
      {alta && !alta.ok && (
        <div style={{
          marginBottom: 14, padding: 13, borderRadius: 12,
          background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.30)',
          fontSize: 12.5, lineHeight: 1.55, color: T.text,
        }}>
          <b style={{ display: 'block', marginBottom: 3 }}>
            {alta.motivo === 'modo_compartido'
              ? 'Este salón no invita cuentas'
              : 'Ahora mismo no se pueden crear cuentas de acceso'}
          </b>
          {alta.detalle ?? 'Consulta con el equipo de Mecha.'}
          {alta.motivo === 'limite_cuentas' && (
            <span style={{ color: T.textTertiary }}>
              {' '}({alta.cuentas} de {alta.maxCuentas}). Si necesitas más, escríbenos y te lo subimos.
            </span>
          )}
        </div>
      )}

      {showForm && (
        <div style={{ marginBottom: 14, padding: 14, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12.5, color: T.textSec, lineHeight: 1.5 }}>
            Le enviamos un correo. Al abrirlo elige su contraseña y, desde ese momento, entra en Mecha con su correo como una persona más de tu salón.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 10 }}>
            <STextInput value={formNombre} onChange={setFormNombre} placeholder="Nombre y apellidos" />
            <STextInput value={formEmail} onChange={setFormEmail} placeholder="correo@ejemplo.com" />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <SSelect width={isMobile ? '100%' : 190} value={formRol} onChange={setFormRol} options={ACCESO_ROLES_INVITABLES} />
            <span style={{ fontSize: 12, color: T.textTertiary }}>{ROL_QUE_HACE[formRol]}</span>
          </div>
          {formRol === 'employee' && (
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12.5, color: T.text, cursor: 'pointer' }}>
              <input type="checkbox" checked={formFicha} onChange={e => setFormFicha(e.target.checked)} style={{ marginTop: 2 }} />
              <span>
                Crearle también su columna en la agenda
                <span style={{ color: T.textTertiary }}> — sin ella entra al software pero nadie puede darle citas.</span>
              </span>
            </label>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Btn variant="primary" size="sm" onClick={crearAcceso} disabled={creando}>{creando ? 'Enviando...' : 'Enviar invitación'}</Btn>
            {formError && <span style={{ fontSize: 12, color: T.danger }}>{formError}</span>}
          </div>
          {creada && (
            <div style={{ padding: 10, background: 'rgba(15,157,107,0.10)', border: '1px solid rgba(15,157,107,0.30)', borderRadius: 10, fontSize: 12, color: T.text }}>
              Invitación enviada a <b>{creada.email}</b>. Aparecerá como pendiente hasta que abra el correo y elija su contraseña.
            </div>
          )}
          {/* La cuenta se creó pero su ficha de la agenda no: sin ficha no hay
              columna donde darle citas, así que se dice aquí y no en un log. */}
          {creada?.aviso && (
            <div style={{ padding: 10, background: 'rgba(244,80,30,0.10)', border: '1px solid rgba(244,80,30,0.30)', borderRadius: 10, fontSize: 12, color: T.text }}>
              {creada.aviso}
            </div>
          )}
        </div>
      )}

      {(pendientes > 0 || sinFicha > 0) && !loading && (
        <div style={{ marginBottom: 12, padding: '10px 12px', background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.28)', borderRadius: 10, fontSize: 12.5, color: T.text, lineHeight: 1.5 }}>
          {pendientes > 0 && (
            <div>
              {pendientes === 1 ? 'Hay 1 invitación sin aceptar' : `Hay ${pendientes} invitaciones sin aceptar`}: esa persona todavía no puede entrar. Puedes reenviarle el correo desde su fila.
            </div>
          )}
          {sinFicha > 0 && (
            <div>
              {sinFicha === 1 ? 'Hay 1 profesional con cuenta pero sin columna en la agenda' : `Hay ${sinFicha} profesionales con cuenta pero sin columna en la agenda`}: entran al software, pero nadie puede darles citas. Se arregla en Equipo, creando su ficha.
            </div>
          )}
        </div>
      )}

      {loadError && (
        <div style={{ marginBottom: 12, fontSize: 12.5, color: T.danger }}>{loadError}</div>
      )}

      {loading ? (
        <div style={{ color: T.textTertiary, fontSize: 13, padding: '8px 0' }}>Cargando cuentas...</div>
      ) : cuentas.length === 0 ? (
        <div style={{ color: T.textTertiary, fontSize: 13, padding: '8px 0' }}>Todavía no hay nadie más con acceso. Invita a tu equipo con el botón de arriba.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {cuentas.map(c => {
            const esYo = c.id === currentUserId;
            const esOwnerTarget = c.role === 'owner';
            const totalOwners = cuentas.filter(x => x.role === 'owner').length;
            const esUnicoOwner = esOwnerTarget && totalOwners <= 1;
            const bloqueado = esYo || (!isOwner && esOwnerTarget) || esUnicoOwner;
            // En la demo compartida las cuentas son atrezzo: no se avisa de nada.
            const estado = IS_DEMO_MODE
              ? { etiqueta: 'Activa', tono: 'success' as const, detalle: 'Puede entrar con su correo y contraseña.' }
              : estadoLegible(c);
            const puedeRetirar = isOwner && !esYo && !esOwnerTarget && !IS_DEMO_MODE;
            const puedeReenviar = !esYo && !IS_DEMO_MODE;
            const avisoFicha = c.role === 'employee' && !c.profesional_id;
            const nombreCompleto = `${c.nombre ?? ''} ${c.apellido ?? ''}`.trim() || 'Sin nombre';

            return (
              <div key={c.id} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px', background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ width: 36, height: 36, borderRadius: 999, background: 'rgba(244,80,30,0.12)', color: T.primaryHi, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 13, flexShrink: 0 }}>
                    {(c.nombre || c.email || '?').trim().charAt(0).toUpperCase()}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: T.text, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: isMobile ? 170 : undefined }}>{nombreCompleto}</span>
                      {esYo && <Badge tone="neutral">Tu cuenta</Badge>}
                      <Badge tone={estado.tono}>{estado.etiqueta}</Badge>
                    </div>
                    <div style={{ fontSize: 11, color: T.textTertiary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.email}</div>
                  </div>
                  <div style={{ flexShrink: 0 }}>
                    <SSelect
                      width={isMobile ? 150 : 150}
                      value={c.role}
                      disabled={bloqueado || savingId === c.id}
                      onChange={v => cambiarRol(c.id, v)}
                      options={optionsFor(c.role)}
                    />
                  </div>
                </div>

                <div style={{ fontSize: 11.5, color: T.textTertiary, paddingLeft: isMobile ? 0 : 48, lineHeight: 1.5 }}>
                  {estado.detalle}
                  {esUnicoOwner ? ' · Único Propietario del salón (siempre debe haber al menos uno).' : ''}
                  {c.profesional_nombre
                    ? ` · Ficha en la agenda: ${c.profesional_nombre}.`
                    : avisoFicha
                      ? ' · Sin columna en la agenda: no se le pueden dar citas.'
                      : ''}
                </div>

                {msg && msg.id === c.id && (
                  <div style={{ fontSize: 11.5, color: msg.ok ? T.success : T.danger, paddingLeft: isMobile ? 0 : 48 }}>{msg.text}</div>
                )}

                {(puedeReenviar || puedeRetirar) && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingLeft: isMobile ? 0 : 48 }}>
                    {puedeReenviar && (
                      <Btn size="sm" onClick={() => reenviar(c.id)} disabled={savingId === c.id}>
                        {c.estado === 'pendiente' ? 'Reenviar invitación' : 'Enviar enlace de contraseña'}
                      </Btn>
                    )}
                    {puedeRetirar && (
                      <Btn size="sm" onClick={() => retirar(c)} disabled={savingId === c.id}>Retirar acceso</Btn>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function TabCuenta({ account, userId, profCount }: { account: AccountInfo | null; userId: string; profCount: number }) {
  const a = account;
  const demo = IS_DEMO_MODE;
  const { lang, setLang } = useAppLang();
  const roleLabel = a?.role ? (ROLE_LABEL[a.role] ?? a.role) : '--';
  const memberSince = a?.creadoEn
    ? new Date(a.creadoEn).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })
    : '--';
  const plazasLibres = Math.max(0, 10 - profCount);

  const [esStaff, setEsStaff] = useState(false);
  useEffect(() => {
    isStaff().then(setEsStaff).catch(() => setEsStaff(false));
  }, []);

  // Edicion del perfil propio (RLS "users can update own profile").
  const [nombre, setNombre] = useState(a?.nombre || '');
  const [apellido, setApellido] = useState(a?.apellido || '');
  const [telefono, setTelefono] = useState(a?.telefono || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedProfile, setSavedProfile] = useState(false);
  const [profileErr, setProfileErr] = useState('');

  // Cambio de contraseña (Supabase Auth, sesion vigente).
  const [pass1, setPass1] = useState('');
  const [pass2, setPass2] = useState('');
  const [savingPass, setSavingPass] = useState(false);
  const [passMsg, setPassMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setNombre(a?.nombre || ''); setApellido(a?.apellido || ''); setTelefono(a?.telefono || '');
  }, [a?.nombre, a?.apellido, a?.telefono]);

  const dirty = nombre !== (a?.nombre || '') || apellido !== (a?.apellido || '') || telefono !== (a?.telefono || '');

  const saveProfile = async () => {
    if (!userId || demo) return;
    setSavingProfile(true); setProfileErr(''); setSavedProfile(false);
    const { error } = await supabase.from('profiles')
      .update({ nombre: nombre.trim(), apellido: apellido.trim(), phone: telefono.trim() })
      .eq('id', userId);
    setSavingProfile(false);
    if (error) { setProfileErr('No se pudo guardar. Intentalo de nuevo.'); return; }
    setSavedProfile(true); setTimeout(() => setSavedProfile(false), 2200);
  };

  const changePassword = async () => {
    if (demo) return;
    setPassMsg(null);
    if (pass1.length < 8) { setPassMsg({ ok: false, text: 'La contraseña necesita al menos 8 caracteres.' }); return; }
    if (pass1 !== pass2) { setPassMsg({ ok: false, text: 'Las dos contraseñas no coinciden.' }); return; }
    setSavingPass(true);
    const { error } = await supabase.auth.updateUser({ password: pass1 });
    setSavingPass(false);
    if (error) { setPassMsg({ ok: false, text: 'No se pudo cambiar. Cierra sesion, vuelve a entrar e intentalo de nuevo.' }); return; }
    setPass1(''); setPass2('');
    setPassMsg({ ok: true, text: 'Contraseña actualizada correctamente.' });
  };

  const copyId = () => {
    if (!a?.negocioId) return;
    try {
      navigator.clipboard?.writeText(a.negocioId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { /* clipboard no disponible */ }
  };

  // Portabilidad RGPD (art. 20): descarga un JSON con los datos del negocio. Que
  // entra lo decide baja_salon_clasificacion() en BD; la RPC exportar_datos_negocio
  // valida en servidor el rol owner/admin.
  const [exportando, setExportando] = useState(false);
  const [exportErr, setExportErr] = useState('');
  const exportarDatos = async () => {
    if (demo) { setExportErr('En la demo compartida no se exportan datos.'); return; }
    setExportErr('');
    setExportando(true);
    type ExportResp = { ok: boolean; error?: string };
    const { data, error } = await supabase.rpc('exportar_datos_negocio');
    setExportando(false);
    const resp = (data ?? null) as ExportResp | null;
    if (error || !resp?.ok) {
      setExportErr(resp?.error || 'No se pudo generar la exportacion.');
      return;
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mecha-export-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Section title="Tus datos" desc="Tu nombre y telefono. Se guardan en tu cuenta y se reflejan en todo el sistema: el mismo dato vale para el software y para la web.">
        {demo && (
          <div style={{ fontSize: 12.5, color: T.textTertiary, background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9, padding: '9px 12px', marginBottom: 4 }}>
            Estas en la demo compartida: aqui los datos no se pueden editar.
          </div>
        )}
        <FieldRow label="Nombre" hint="Como apareces en el equipo y en el historial de citas.">
          <STextInput value={nombre} onChange={setNombre} width={260} disabled={demo} placeholder="Tu nombre" />
        </FieldRow>
        <FieldRow label="Apellidos" hint="Opcional.">
          <STextInput value={apellido} onChange={setApellido} width={260} disabled={demo} placeholder="Tus apellidos" />
        </FieldRow>
        <FieldRow label="Telefono" hint="Para avisos y contacto.">
          <div style={{ width: 240 }}><PhoneInput compact value={telefono} onChange={(e164) => setTelefono(e164)} disabled={demo} placeholder="600 000 000" /></div>
        </FieldRow>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
          {profileErr ? <span style={{ fontSize: 12, color: T.danger, fontWeight: 600 }}>{profileErr}</span> : null}
          {savedProfile ? <span style={{ fontSize: 12, color: T.success, fontWeight: 600 }}>Guardado</span> : null}
          <Btn variant="primary" size="sm" icon="check" onClick={saveProfile} disabled={demo || !dirty || savingProfile}>
            {savingProfile ? 'Guardando...' : 'Guardar cambios'}
          </Btn>
        </div>
      </Section>

      <Section title="Acceso y seguridad" desc="Tu email de acceso y tu contraseña.">
        <FieldRow label="Email de acceso" hint="Tu identificador para iniciar sesion. Por seguridad, para cambiarlo escribe a soporte.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <ReadValue mono>{a?.email || '--'}</ReadValue>
            <Badge tone="success">Verificado</Badge>
          </div>
        </FieldRow>
        <FieldRow label="Rol" hint="Define que puedes ver y editar dentro de Mecha.">
          <Badge tone="primary">{roleLabel}</Badge>
        </FieldRow>
        <FieldRow label="Nueva contraseña" hint="Minimo 8 caracteres.">
          <STextInput value={pass1} onChange={setPass1} width={220} disabled={demo} type="password" leadingIcon="lock" placeholder="Nueva contraseña" />
        </FieldRow>
        <FieldRow label="Repite la contraseña" hint="Para confirmar que no hay erratas.">
          <STextInput value={pass2} onChange={setPass2} width={220} disabled={demo} type="password" leadingIcon="lock" placeholder="Repite la contraseña" />
        </FieldRow>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
          {passMsg ? <span style={{ fontSize: 12, color: passMsg.ok ? T.success : T.danger, fontWeight: 600 }}>{passMsg.text}</span> : null}
          <Btn variant="primary" size="sm" icon="lock" onClick={changePassword} disabled={demo || savingPass || !pass1 || !pass2}>
            {savingPass ? 'Guardando...' : 'Cambiar contraseña'}
          </Btn>
        </div>
        <FieldRow label="Miembro desde" hint="Fecha en la que se creo esta cuenta.">
          <ReadValue>{memberSince}</ReadValue>
        </FieldRow>
      </Section>

      <Section title="Idioma de la aplicación" desc="Idioma de la interfaz del software. Los mensajes automáticos a clientes (WhatsApp, recordatorios) usan el idioma del portal del salón.">
        <FieldRow label="Idioma" hint="Cambio inmediato; se guarda en este navegador.">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {APP_LANGS.map((l) => {
              const activo = lang === l.code;
              return (
                <button
                  key={l.code}
                  className={activo ? 'cfg-chip is-active' : 'cfg-chip'}
                  onClick={() => setLang(l.code as AppLang)}
                  style={{
                    padding: '7px 12px', borderRadius: 999,
                    border: `1px solid ${activo ? T.primary : T.border}`,
                    background: activo ? T.primarySoft : T.bg,
                    color: activo ? T.primary : T.text,
                    fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                  }}
                >
                  <b style={{ fontSize: 10, color: T.primary, letterSpacing: 0.4 }}>{l.code.toUpperCase()}</b>
                  <span>{l.label}</span>
                </button>
              );
            })}
          </div>
        </FieldRow>
      </Section>

      {esStaff && (
        <Section title="Panel de Staff Mecha" desc="Acceso exclusivo para el equipo interno y fundadores de Mecha OS.">
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            gap: 16, padding: '16px 20px', borderRadius: 14,
            background: 'linear-gradient(135deg, rgba(124,108,240,0.12), rgba(244,80,30,0.08))',
            border: '1px solid rgba(124,108,240,0.3)', flexWrap: 'wrap',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{
                width: 42, height: 42, borderRadius: 11,
                background: 'linear-gradient(135deg, #7c6cf0, #f4501e)',
                display: 'grid', placeItems: 'center', color: '#fff', fontSize: 20, flexShrink: 0,
              }}>
                🛡️
              </div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: T.text }}>Panel de Control & Solicitudes Staff</div>
                <div style={{ fontSize: 12.5, color: T.textSec, marginTop: 2 }}>
                  Gestionar solicitudes, altas de salones, estado de cuentas y fichas del directorio público.
                </div>
              </div>
            </div>
            <Btn
              variant="primary"
              size="md"
              icon="chevron-right"
              onClick={() => { window.location.href = '/admin.html'; }}
            >
              Abrir Panel de Staff
            </Btn>
          </div>
        </Section>
      )}

      <Section title="Negocio" desc="El salon al que pertenece esta cuenta. El nombre del salon se edita en General.">
        <FieldRow label="Nombre del salon" hint="Se edita desde General > Datos del negocio.">
          <ReadValue>{a?.nombreNegocio || '--'}</ReadValue>
        </FieldRow>
        <FieldRow label="ID de negocio" hint="Referencia interna unica de tu salon.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <ReadValue mono width={320}>{a?.negocioId || '--'}</ReadValue>
            <IconBtn icon={copied ? 'check' : 'copy'} tone={copied ? 'primary' : 'neutral'} onClick={copyId} title="Copiar ID" />
            {copied && <span style={{ fontSize: 11, fontWeight: 600, color: T.primaryHi }}>Copiado</span>}
          </div>
        </FieldRow>
      </Section>

      {/* El recorrido guiado enfoca AQUI en esta pestana ("tu plan y tu
          facturacion"). Sin la marca cogia la primera seccion del panel, que es
          "Tus datos" — tu nombre y tu telefono, que no es de lo que habla. */}
      <div data-demo-config="cuenta">
        <SeccionSuscripcion userId={userId} role={a?.role || ''} />
      </div>

      <Section title="Plazas del equipo" desc="Las fichas que caben en tu agenda. Para cualquier duda de facturacion, escribenos.">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
          <StatBox label="Fichas en la agenda" value={`${profCount} / 10`} sub={`${plazasLibres} ${plazasLibres === 1 ? 'plaza disponible' : 'plazas disponibles'}`} />
        </div>
        <div style={{ marginTop: 14, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Btn
            variant="ghost" size="sm" icon="mail"
            onClick={() => {
              const negocio = a?.nombreNegocio || '';
              const subject = encodeURIComponent('Mecha - Gestion de plan' + (negocio ? ` (${negocio})` : ''));
              const body = encodeURIComponent(
                `Hola equipo de Mecha,\n\nQuiero revisar mi plan o facturacion.\n\n` +
                `Salon: ${negocio || '--'}\nID de negocio: ${a?.negocioId || '--'}\nEmail: ${a?.email || '--'}\n\nGracias.`
              );
              window.location.href = `mailto:${SOPORTE_EMAIL}?subject=${subject}&body=${body}`;
            }}
          >
            Gestionar plan
          </Btn>
        </div>
      </Section>

      <Section title="Exportar tus datos (RGPD)" desc="Portabilidad de datos (art. 20 RGPD): descarga un archivo JSON con los datos de tu salón: clientas, citas, cobros, presupuestos, fichas técnicas y equipo. Tus datos salen contigo cuando quieras. Solo disponible para gestores.">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'flex-end', marginTop: 4, flexWrap: 'wrap' }}>
          {exportErr ? <span style={{ fontSize: 12, color: T.danger, fontWeight: 600 }}>{exportErr}</span> : null}
          <Btn variant="ghost" size="sm" onClick={exportarDatos} disabled={demo || exportando}>
            {exportando ? 'Preparando...' : 'Descargar mis datos (JSON)'}
          </Btn>
        </div>
      </Section>

      <Section title="Zona de peligro (RGPD)" desc="Eliminación de la cuenta y derecho al olvido. Conforme al Reglamento General de Protección de Datos (RGPD), puedes eliminar tu cuenta. Esta acción eliminará tu perfil y desactivará tu acceso de forma permanente. Si tienes datos vinculados que no pueden borrarse físicamente de inmediato, el sistema te lo indicará.">
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
          <Btn
            variant="danger"
            size="sm"
            icon="trash"
            onClick={async () => {
              if (demo) {
                alert('Modo demo: no se pueden eliminar cuentas.');
                return;
              }
              const confirmEmail = window.prompt(`Para confirmar la eliminación permanente de tu cuenta, por favor escribe tu correo electrónico (${a?.email}):`);
              if (!confirmEmail) return;
              if (confirmEmail.trim().toLowerCase() !== (a?.email || '').toLowerCase().trim()) {
                alert('El correo electrónico introducido no coincide.');
                return;
              }
              if (!window.confirm('¿Estás absolutamente seguro de que quieres eliminar tu cuenta? Esta acción es irreversible y perderás acceso de forma permanente.')) return;
              
              setSavingProfile(true);
              const { error } = await supabase.rpc('eliminar_propia_cuenta');
              setSavingProfile(false);

              // Un salon con datos no se cierra borrando una cuenta: hay que devolverle sus
              // datos, parar la suscripcion y conservar lo fiscal. Eso lo tramita el equipo.
              if (error?.message?.includes('baja_salon_requerida')) {
                if (!window.confirm('Eres titular de un salón con datos, así que tu cuenta no se puede borrar por sí sola. Para cerrarlo te entregamos una copia, cancelamos la suscripción y borramos los datos de tus clientas, conservando solo lo que la ley obliga. ¿Quieres solicitar la baja del salón?')) return;
                const asunto = 'Solicitud de baja del salón';
                const mensaje = `El titular solicita la baja del salón ${a?.nombreNegocio || ''}.`;
                const { error: errorSolicitud } = await supabase.rpc('crear_mensaje_soporte', {
                  p_asunto: asunto,
                  p_mensaje: mensaje,
                  p_origen: 'ajustes',
                });
                if (errorSolicitud) {
                  alert(mensajeDeError(errorSolicitud, 'No se pudo enviar la solicitud de baja.'));
                  return;
                }
                void supabase.functions.invoke('notificar-soporte', {
                  body: { asunto, mensaje, negocio: a?.nombreNegocio, autor_email: a?.email },
                }).then(() => {}, () => {});
                alert('Solicitud enviada. Te escribiremos para entregarte la copia y cerrar el salón en un máximo de 30 días.');
              } else if (error) {
                alert(mensajeDeError(error, 'No se pudo eliminar la cuenta.'));
              } else {
                alert('Tu cuenta ha sido eliminada correctamente conforme al RGPD.');
                await supabase.auth.signOut();
                window.location.href = '/index.html';
              }
            }}
          >
            Eliminar mi cuenta permanentemente
          </Btn>
        </div>
      </Section>
    </>
  );
}

// ===========================================================================
// Tab: Soporte — el usuario nos escribe (mailto desde su propio cliente)
// ===========================================================================

function TabSoporte({ account }: { account: AccountInfo | null }) {
  const { isMobile } = useResponsive();
  const a = account;

  // Mensaje directo "a traves de Mecha": aterriza al instante en el panel de
  // staff (soporte_mensajes), sin depender de que el navegador tenga un
  // cliente de correo configurado. El mailto: de mas abajo sigue existiendo
  // para quien prefiera ese camino.
  const ASUNTOS_DIRECTOS = ['Reporte de problema', 'Sugerencia', 'Facturación y plan', 'Ayuda con el uso', 'Otro'];
  const [asuntoDirecto, setAsuntoDirecto] = useState(ASUNTOS_DIRECTOS[0]);
  const [mensajeDirecto, setMensajeDirecto] = useState('');
  const [enviandoDirecto, setEnviandoDirecto] = useState(false);
  const [enviadoDirecto, setEnviadoDirecto] = useState(false);
  const [errorDirecto, setErrorDirecto] = useState('');

  const enviarMensajeDirecto = useCallback(async () => {
    if (!mensajeDirecto.trim()) { setErrorDirecto('Escribe el mensaje antes de enviarlo.'); return; }
    setEnviandoDirecto(true);
    setErrorDirecto('');
    const { error } = await supabase.rpc('crear_mensaje_soporte', {
      p_asunto: asuntoDirecto,
      p_mensaje: mensajeDirecto.trim(),
      // Ver el comentario gemelo en ayuda.web.tsx: al staff le llegaban iguales
      // los mensajes de los dos formularios.
      p_origen: 'ajustes',
    });
    setEnviandoDirecto(false);
    if (error) { setErrorDirecto(mensajeDeError(error, 'No se pudo enviar el mensaje.')); return; }
    setEnviadoDirecto(true);
    setMensajeDirecto('');
    // Aviso por correo al equipo: si falla, el ticket ya esta guardado y visible en el panel.
    void supabase.functions.invoke('notificar-soporte', {
      body: { asunto: asuntoDirecto, mensaje: mensajeDirecto.trim(), negocio: a?.nombreNegocio, autor_email: a?.email },
    }).then(() => {}, () => {});
  }, [asuntoDirecto, mensajeDirecto, a]);

  const buildMailto = (asunto: string, extra?: string) => {
    const negocio = a?.nombreNegocio || '';
    const subject = encodeURIComponent(`Mecha - ${asunto}` + (negocio ? ` (${negocio})` : ''));
    const body = encodeURIComponent(
      `Hola equipo de Mecha,\n\n${extra ?? 'Cuentanos en que podemos ayudarte...'}\n\n` +
      `------------------------------\n` +
      `Salon: ${negocio || '--'}\n` +
      `ID de negocio: ${a?.negocioId || '--'}\n` +
      `Email de la cuenta: ${a?.email || '--'}\n` +
      `Rol: ${a?.role ? (ROLE_LABEL[a.role] ?? a.role) : '--'}`
    );
    return `mailto:${SOPORTE_EMAIL}?subject=${subject}&body=${body}`;
  };

  const TEMAS: { icon: string; title: string; desc: string; asunto: string; intro: string }[] = [
    { icon: 'warning', title: 'Reportar un problema', desc: 'Algo no funciona como deberia. Cuentanos que ha pasado y lo revisamos.', asunto: 'Reporte de problema', intro: 'He encontrado un problema:\n\n(describe que estabas haciendo y que ha fallado)' },
    { icon: 'star', title: 'Sugerencia o mejora', desc: 'Cuentanos que echas en falta. Tus ideas guian lo que construimos.', asunto: 'Sugerencia', intro: 'Me gustaria proponer una mejora:\n\n(describe tu idea)' },
    { icon: 'percent', title: 'Facturacion y plan', desc: 'Dudas sobre tu suscripcion, facturas o ampliar plazas de profesionales.', asunto: 'Facturacion y plan', intro: 'Tengo una consulta sobre mi plan / facturacion:\n\n(escribe tu duda)' },
    { icon: 'info', title: 'Como se usa algo', desc: 'No encuentras una funcion o no sabes como configurarla. Te guiamos.', asunto: 'Ayuda con el uso', intro: 'Necesito ayuda para usar Mecha:\n\n(escribe tu pregunta)' },
  ];

  return (
    <>
      <div style={{ marginBottom: 16, padding: '14px 18px', background: 'rgba(244,80,30,0.06)', border: '1px solid rgba(244,80,30,0.22)', borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: T.text, marginBottom: 2 }}>📚 Centro de Ayuda y Manuales de Mecha</div>
          <div style={{ fontSize: 12.5, color: T.textSec }}>Consulta guías paso a paso de cada módulo, preguntas frecuentes o pregunta directamente a Chispa por voz o chat.</div>
        </div>
        <a href="/ayuda" style={{ padding: '8px 14px', borderRadius: 10, background: T.primary, color: '#fff', textDecoration: 'none', fontWeight: 700, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span>Ir a Ayuda & Manuales</span>
          <span>→</span>
        </a>
      </div>

      {/* Hero de soporte */}
      <div style={{
        display: 'flex', alignItems: 'flex-start', gap: 16,
        padding: '22px 24px', borderRadius: 16, marginBottom: 16,
        background: 'linear-gradient(135deg, rgba(244,80,30,0.08), rgba(192,38,10,0.04))',
        border: `1px solid rgba(244,80,30,0.18)`,
      }}>
        <div style={{
          width: 48, height: 48, borderRadius: 13, flexShrink: 0,
          background: `linear-gradient(135deg, ${T.primaryHi}, ${T.primary})`,
          display: 'grid', placeItems: 'center', color: '#fff',
          boxShadow: '0 8px 24px rgba(244,80,30,.32)',
        }}>
          <SettingsIcon name="mail" size={22} color="#fff" />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ margin: '2px 0 6px', fontSize: 18, fontWeight: 700, color: T.text, letterSpacing: -0.3 }}>
            Estamos aqui para ayudarte
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: T.textSecondary, lineHeight: 1.6, maxWidth: 620 }}>
            Escribenos y un humano de verdad te responde. Adjuntamos automaticamente los datos de tu salon
            para resolverlo cuanto antes, asi no tienes que buscar nada.
          </p>
        </div>
      </div>

      {/* Mensaje directo: aterriza al instante en el panel de Mecha */}
      <Section title="Mándanos un mensaje directo" desc="Llega al instante a nuestro panel, sin depender de tu correo. Es el camino más rápido.">
        {enviadoDirecto ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 10, background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.3)' }}>
            <SettingsIcon name="check" size={16} color="#34d399" />
            <span style={{ fontSize: 13, color: T.text }}>Mensaje enviado. Te responderemos pronto.</span>
            <Btn variant="ghost" size="sm" onClick={() => setEnviadoDirecto(false)}>Enviar otro</Btn>
          </div>
        ) : (
          <>
            <FieldRow label="Asunto">
              <SSelect
                value={asuntoDirecto}
                onChange={setAsuntoDirecto}
                options={ASUNTOS_DIRECTOS.map(a2 => ({ value: a2, label: a2 }))}
                width={260}
              />
            </FieldRow>
            <FieldRow label="Mensaje" full>
              <textarea
                value={mensajeDirecto}
                onChange={(e) => setMensajeDirecto(e.target.value)}
                placeholder="Cuéntanos qué ha pasado..."
                style={{
                  width: '100%', minHeight: 90, padding: '10px 12px',
                  background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9,
                  color: T.text, fontSize: 13, fontFamily: 'inherit', outline: 'none',
                  resize: 'vertical', boxSizing: 'border-box', lineHeight: 1.5,
                }}
              />
            </FieldRow>
            {errorDirecto && <div style={{ fontSize: 12, color: '#f87171', marginBottom: 8 }}>{errorDirecto}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Btn variant="primary" icon="mail" onClick={enviarMensajeDirecto} disabled={enviandoDirecto || !mensajeDirecto.trim()}>
                {enviandoDirecto ? 'Enviando...' : 'Enviar mensaje'}
              </Btn>
            </div>
          </>
        )}
      </Section>

      {/* Motivos de contacto */}
      <Section title="Cuentanos en que podemos ayudarte" desc="Elige un tema y te abrimos un correo ya preparado en tu aplicacion de email. Solo tienes que escribir y enviar.">
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12, paddingTop: 4 }}>
          {TEMAS.map(t => (
            <button
              key={t.asunto}
              onClick={() => { window.location.href = buildMailto(t.asunto, t.intro); }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLElement).style.borderColor = 'rgba(244,80,30,0.3)';
                (e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)';
                (e.currentTarget as HTMLElement).style.background = T.bgCardHi;
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLElement).style.borderColor = T.border;
                (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
                (e.currentTarget as HTMLElement).style.background = T.bg;
              }}
              style={{
                display: 'flex', alignItems: 'flex-start', gap: 12, textAlign: 'left',
                padding: 16, borderRadius: 12, cursor: 'pointer',
                background: T.bg, border: `1px solid ${T.border}`,
                transition: 'all .15s ease',
              }}
            >
              <span style={{
                width: 38, height: 38, borderRadius: 10, flexShrink: 0,
                background: T.primarySoft, display: 'grid', placeItems: 'center',
              }}>
                <SettingsIcon name={t.icon} size={18} color={T.primaryHi} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700, color: T.text, marginBottom: 3 }}>{t.title}</span>
                <span style={{ display: 'block', fontSize: 11.5, color: T.textTertiary, lineHeight: 1.5 }}>{t.desc}</span>
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', color: T.textTertiary, paddingTop: 2 }}>
                <SettingsIcon name="chevR" size={14} />
              </span>
            </button>
          ))}
        </div>
      </Section>

      {/* Canales directos */}
      <Section title="Canales directos" desc="Tambien puedes contactarnos por estos medios. Horario de atencion de lunes a viernes, 9:00 - 19:00.">
        <FieldRow label="Email de soporte" hint="Respuesta habitual en menos de 24 horas laborables.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <ReadValue mono>{SOPORTE_EMAIL}</ReadValue>
            <Btn
              variant="primary" size="sm" icon="mail"
              onClick={() => { window.location.href = buildMailto('Consulta'); }}
            >
              Escribir email
            </Btn>
          </div>
        </FieldRow>
        <FieldRow label="Telefono" hint="Para urgencias durante el horario de atencion.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <ReadValue mono>{SOPORTE_TEL}</ReadValue>
            <Btn variant="ghost" size="sm" icon="phone" onClick={() => { window.location.href = `tel:${SOPORTE_TEL}`; }}>
              Llamar
            </Btn>
          </div>
        </FieldRow>
      </Section>
    </>
  );
}

// ===========================================================================
// Tab: Horarios
// ===========================================================================

// Festivos / cierres del salon completo (dia completo, nivel negocio). Distinto de
// los bloqueos por profesional. La agenda lo pinta como cerrado y el portal publico
// no ofrece huecos ese dia (RPC disponibilidad_publica / portal_dias_disponibles).
interface CierreNegocio { id: string; fecha: string; motivo: string | null; }

function CierresNegocioSection({ negocioId }: { negocioId: string }) {
  const demo = IS_DEMO_MODE;
  const [cierres, setCierres] = useState<CierreNegocio[]>([]);
  const [loading, setLoading] = useState(true);
  const [nuevaFecha, setNuevaFecha] = useState('');
  const [nuevoMotivo, setNuevoMotivo] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const cargar = useCallback(async () => {
    if (!negocioId) return;
    setLoading(true);
    const hoy = new Date().toISOString().slice(0, 10);
    const { data } = await supabase
      .from('cierres_negocio')
      .select('id, fecha, motivo')
      .eq('negocio_id', negocioId)
      .gte('fecha', hoy)
      .order('fecha', { ascending: true });
    setCierres((data as CierreNegocio[]) ?? []);
    setLoading(false);
  }, [negocioId]);

  useEffect(() => { void cargar(); }, [cargar]);

  const anadir = async () => {
    setErr('');
    if (!nuevaFecha) { setErr('Elige una fecha.'); return; }
    if (demo) { setErr('En la demo compartida no se pueden anadir cierres.'); return; }
    setSaving(true);
    const { error } = await supabase.from('cierres_negocio').insert({
      negocio_id: negocioId,
      fecha: nuevaFecha,
      motivo: nuevoMotivo.trim() || null,
    });
    setSaving(false);
    if (error) {
      setErr(error.code === '23505' ? 'Ese dia ya esta marcado como cerrado.' : (error.message || 'No se pudo guardar el cierre.'));
      return;
    }
    setNuevaFecha(''); setNuevoMotivo('');
    void cargar();
  };

  const eliminar = async (id: string) => {
    setErr('');
    const { error } = await supabase.from('cierres_negocio').delete().eq('id', id);
    if (error) { setErr(error.message || 'No se pudo eliminar.'); return; }
    setCierres(cs => cs.filter(c => c.id !== id));
  };

  const fmtFecha = (f: string) => {
    const d = new Date(f + 'T00:00:00');
    return isNaN(d.getTime()) ? f : d.toLocaleDateString('es-ES', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  };

  return (
    <Section title="Festivos y cierres del salon" desc="Dias completos en los que el salon no abre (festivos, vacaciones, dias sueltos). La agenda los muestra cerrados y la reserva online no ofrece huecos esos dias. Distinto de los bloqueos por profesional.">
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 11, color: T.textTertiary, marginBottom: 4 }}>Fecha</div>
          <input type="date" value={nuevaFecha} min={new Date().toISOString().slice(0, 10)} onChange={e => setNuevaFecha(e.target.value)}
            style={{ height: 40, padding: '0 10px', background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: 10, color: T.text, fontSize: 13, colorScheme: 'dark' }} />
        </div>
        <div style={{ flex: '1 1 180px', minWidth: 0 }}>
          <div style={{ fontSize: 11, color: T.textTertiary, marginBottom: 4 }}>Motivo (opcional)</div>
          <STextInput value={nuevoMotivo} onChange={setNuevoMotivo} placeholder="Ej. Festivo local, vacaciones..." />
        </div>
        <Btn variant="primary" size="sm" onClick={anadir} disabled={saving || demo || !nuevaFecha}>
          {saving ? 'Guardando...' : 'Anadir cierre'}
        </Btn>
      </div>

      {err ? <div style={{ fontSize: 12, color: T.danger, fontWeight: 600, marginBottom: 10 }}>{err}</div> : null}
      {demo ? <div style={{ fontSize: 12, color: T.textTertiary, marginBottom: 10 }}>En la demo compartida los cierres estan desactivados.</div> : null}

      {loading ? (
        <div style={{ fontSize: 12, color: T.textTertiary }}>Cargando...</div>
      ) : cierres.length === 0 ? (
        <div style={{ fontSize: 12, color: T.textTertiary }}>No hay cierres proximos. Anade festivos o dias de vacaciones arriba.</div>
      ) : (
        <div style={{ borderTop: `1px solid ${T.border}` }}>
          {cierres.map(c => (
            <div key={c.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 0', borderBottom: `1px solid ${T.border}` }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: T.text, textTransform: 'capitalize' }}>{fmtFecha(c.fecha)}</div>
                {c.motivo ? <div style={{ fontSize: 11.5, color: T.textTertiary, marginTop: 1 }}>{c.motivo}</div> : null}
              </div>
              <IconBtn icon="trash" size={30} title="Quitar cierre" onClick={() => eliminar(c.id)} />
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

function TabHorarios({ config, setC, diasHorario, setDiasHorario }: {
  config: ConfigState; setC: (k: keyof ConfigState, v: any) => void;
  diasHorario: Record<number, DiaHorario>; setDiasHorario: (v: Record<number, DiaHorario>) => void;
}) {
  // En movil la fila '160px 1fr auto' aplastaba las horas fuera de pantalla:
  // pasa a dos lineas (dia + copiar / horas debajo a ancho completo).
  const { isMobile } = useResponsive();
  const toggleDay = (i: number) => {
    setDiasHorario({ ...diasHorario, [i]: { ...diasHorario[i], abierto: !diasHorario[i].abierto } });
  };
  const setDayValue = (i: number, field: keyof DiaHorario, val: string) => {
    setDiasHorario({ ...diasHorario, [i]: { ...diasHorario[i], [field]: val } });
  };
  const copyToAll = (sourceIdx: number) => {
    const src = diasHorario[sourceIdx];
    const next = { ...diasHorario };
    [0, 1, 2, 3, 4, 5, 6].forEach(i => {
      next[i] = { ...next[i], apertura: src.apertura, cierre: src.cierre, pausa_inicio: src.pausa_inicio, pausa_fin: src.pausa_fin };
    });
    setDiasHorario(next);
  };

  const applyTemplate = (tpl: string) => {
    if (tpl === 'l-v') {
      const next: Record<number, DiaHorario> = {};
      [0, 1, 2, 3, 4].forEach(i => { next[i] = { abierto: true, apertura: '09:00', cierre: '20:00', pausa_inicio: '14:00', pausa_fin: '16:00' }; });
      [5, 6].forEach(i => { next[i] = { abierto: false, apertura: '10:00', cierre: '14:00', pausa_inicio: '', pausa_fin: '' }; });
      setDiasHorario(next);
    } else if (tpl === 'l-s') {
      const next: Record<number, DiaHorario> = {};
      [0, 1, 2, 3, 4].forEach(i => { next[i] = { abierto: true, apertura: '09:00', cierre: '20:00', pausa_inicio: '', pausa_fin: '' }; });
      next[5] = { abierto: true, apertura: '09:00', cierre: '15:00', pausa_inicio: '', pausa_fin: '' };
      next[6] = { abierto: false, apertura: '10:00', cierre: '14:00', pausa_inicio: '', pausa_fin: '' };
      setDiasHorario(next);
    }
  };

  return (
    <>
      <Section
        title="Horario de apertura del salon"
        desc="A que hora abre y cierra el LOCAL cada dia, y su cierre del mediodia si lo tiene. Las citas no podran crearse fuera de este rango. El horario de trabajo de cada persona es otra cosa y se toca en su ficha, dentro de Equipo: alli se avisa si el horario de alguien se sale de lo que abre el salon."
        action={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, color: T.textTertiary }}>Plantilla rapida</span>
            <SSelect width={200} value="" onChange={applyTemplate} options={[
              { value: 'l-v', label: 'L-V con pausa 14-16' },
              { value: 'l-s', label: 'L-V completo, S corto' },
            ]} placeholder="Cargar plantilla..." />
          </div>
        }
      >
        <div style={{ borderTop: `1px solid ${T.border}` }}>
          {[0, 1, 2, 3, 4, 5, 6].map(i => {
            const d = diasHorario[i] || DEFAULT_DIA;
            const open = d.abierto;
            const isWeekend = i >= 5;
            return (
              <div key={i} style={isMobile ? {
                display: 'flex', flexWrap: 'wrap',
                alignItems: 'center', gap: 10,
                padding: '12px 0',
                borderBottom: i < 6 ? `1px solid ${T.border}` : 'none',
                opacity: open ? 1 : 0.55,
                transition: 'opacity .2s',
              } : {
                display: 'grid', gridTemplateColumns: '160px 1fr auto',
                alignItems: 'center', gap: 16,
                padding: '12px 0',
                borderBottom: i < 6 ? `1px solid ${T.border}` : 'none',
                opacity: open ? 1 : 0.55,
                transition: 'opacity .2s',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, ...(isMobile ? { order: 0, flex: '1 1 auto' } : {}) }}>
                  <Toggle on={open} onChange={() => toggleDay(i)} />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: open ? T.text : T.textSecondary }}>{DAY_LABELS[i]}</div>
                    <div style={{ fontSize: 10.5, color: T.textTertiary, marginTop: 1 }}>
                      {open ? 'Abierto' : isWeekend ? 'Cerrado (fin de semana)' : 'Cerrado'}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', ...(isMobile ? { order: 2, flexBasis: '100%' } : {}) }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 11, color: T.textTertiary, width: 28 }}>De</span>
                    <TimeInput value={d.apertura || ''} onChange={v => setDayValue(i, 'apertura', v)} disabled={!open} />
                    <span style={{ fontSize: 11, color: T.textTertiary, padding: '0 4px' }}>a</span>
                    <TimeInput value={d.cierre || ''} onChange={v => setDayValue(i, 'cierre', v)} disabled={!open} />
                  </div>
                  <div style={{ width: 1, height: 24, background: T.border, margin: '0 4px' }} />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {/* Es el cierre del LOCAL al mediodia. No confundir con las
                        pausas de fichaje de cada persona (Mi jornada). */}
                    <span style={{ fontSize: 11, color: T.textTertiary }} title="Cierre del local al mediodia">Cierre mediodía</span>
                    <TimeInput value={d.pausa_inicio || ''} onChange={v => setDayValue(i, 'pausa_inicio', v)} disabled={!open} />
                    <span style={{ fontSize: 11, color: T.textTertiary, padding: '0 4px' }}>--</span>
                    <TimeInput value={d.pausa_fin || ''} onChange={v => setDayValue(i, 'pausa_fin', v)} disabled={!open} />
                  </div>
                </div>

                <div style={isMobile ? { order: 1, marginLeft: 'auto' } : undefined}>
                  <IconBtn icon="copy" size={28} title="Copiar este horario al resto de la semana" onClick={() => copyToAll(i)} disabled={!open} />
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Slots y vista del calendario" desc="Granularidad de la agenda y que se muestra al abrir la pantalla de citas.">
        <FieldRow label="Intervalo de slots" hint="Cuantos minutos ocupa cada fila en la cuadricula de la agenda. Afecta a la precision visual, no a las duraciones reales.">
          <Segmented value={config.slotInterval} onChange={v => setC('slotInterval', v)} options={[
            { value: 15, label: '15 min' },
            { value: 30, label: '30 min' },
            { value: 60, label: '60 min' },
          ]} />
        </FieldRow>
        <FieldRow label="Vista por defecto" hint="Que se muestra al abrir la agenda. Dia es lo recomendado para mas de 4 profesionales.">
          <Segmented value={config.defaultView} onChange={v => setC('defaultView', v)} options={[
            { value: 'dia', label: 'Dia' },
            { value: 'semana', label: 'Semana' },
            { value: 'mes', label: 'Mes' },
          ]} />
        </FieldRow>
        <FieldRow label="Inicio de semana" hint="Primer dia de la columna semanal y de los informes.">
          <Segmented value={config.startOfWeek} onChange={v => setC('startOfWeek', v)} options={[
            { value: 'lun', label: 'Lunes' },
            { value: 'dom', label: 'Domingo' },
          ]} />
        </FieldRow>
        <FieldRow label="Mostrar horas no laborables" hint="Si esta desactivado, la agenda muestra solo el rango de apertura. Activarlo es util para crear citas excepcionales.">
          <Toggle on={config.showOutsideHours} onChange={v => setC('showOutsideHours', v)}
            label={config.showOutsideHours ? 'Mostrando 24 h' : 'Solo horas abiertas'} />
        </FieldRow>
        <FieldRow label="Compactar horas vacias" hint="Colapsa automaticamente las franjas sin citas en la vista de semana. Mejora la densidad visual.">
          <Toggle on={config.compactEmpty} onChange={v => setC('compactEmpty', v)}
            label={config.compactEmpty ? 'Compactado' : 'Mostrar todas las franjas'} />
        </FieldRow>
      </Section>
    </>
  );
}

// ===========================================================================
// Tab: Servicios
// ===========================================================================

// En movil la fila de servicio pasa de grid de 5 columnas con 410px fijos
// (que dejaba el NOMBRE a ancho 0) a dos lineas: nombre + datos.
function TabServicios({ services, profesionales, profId, setProfId, allOverrides, getOverride, duracionesProf, profSelData, variantCounts, catPricing, categorias, isOwnerUser, onManageCategorias, onOpenImportarIA, onOpenTecnificarIA, onEdit, onToggle, onMoveCategory, onDelete, onSaveOverride, onResetOverride, onSaveDurProf, onResetDurProf }: {
  services: Servicio[]; profesionales: any[];
  profId: string | null; setProfId: (id: string | null) => void;
  allOverrides: Override[]; getOverride: (sid: string) => Override | undefined;
  duracionesProf: DuracionProf[];
  profSelData: any;
  variantCounts: Record<string, number>;
  catPricing: Record<string, Record<string, number>>;
  categorias: CategoriaServicio[]; isOwnerUser: boolean; onManageCategorias: () => void;
  onOpenImportarIA?: () => void;
  onOpenTecnificarIA?: () => void;
  onEdit: (s: Servicio) => void; onToggle: (s: Servicio) => void;
  onMoveCategory: (servicioId: string, categoriaId: string | null) => Promise<void>;
  onDelete: (id: string) => void;
  onSaveOverride: (sid: string, patch: Partial<Override>) => Promise<void>;
  onResetOverride: (sid: string) => Promise<void>;
  onSaveDurProf: (serviceId: string, profId: string, field: string, value: number) => Promise<void>;
  onResetDurProf: (serviceId: string, profId: string) => Promise<void>;
}) {
  const { isMobile, isTablet } = useResponsive();
  const [search, setSearch] = useState('');
  const [expandedDur, setExpandedDur] = useState<string | null>(null);
  const [movingServiceId, setMovingServiceId] = useState<string | null>(null);
  const categoriaNombrePorId = useMemo(() => new Map(categorias.map(c => [c.id, c.nombre.toLowerCase()])), [categorias]);
  const filtered = useMemo(() => {
    if (!search.trim()) return services;
    const q = search.toLowerCase();
    return services.filter(s => s.nombre.toLowerCase().includes(q) || (s.categoria_id && categoriaNombrePorId.get(s.categoria_id)?.includes(q)));
  }, [services, search, categoriaNombrePorId]);

  const sinReposoCount = useMemo(() => {
    return services.filter(s => s.activo !== false && (!s.duracion_espera_min || s.duracion_espera_min <= 0)).length;
  }, [services]);

  // Separamos los servicios puntuales (creados al vuelo desde una cita) en su
  // propio grupo, para que no ensucien las categorias normales del catalogo.
  const filteredNormales = useMemo(() => filtered.filter(s => !s.es_puntual), [filtered]);
  const filteredPuntuales = useMemo(() => filtered.filter(s => s.es_puntual), [filtered]);
  const grupos = useMemo(() => {
    const g: { key: string; label: string; color: string | null; items: Servicio[]; puntual: boolean }[] =
      categorias
        .map(cat => ({
          key: cat.id, label: cat.nombre, color: cat.color,
          items: filteredNormales.filter(s => s.categoria_id === cat.id),
          puntual: false,
        }))
        .filter(grp => grp.items.length > 0);
    const sinCategoria = filteredNormales.filter(s => !s.categoria_id);
    if (sinCategoria.length > 0) {
      g.push({ key: '__sin_categoria__', label: 'Sin categoria', color: null, items: sinCategoria, puntual: false });
    }
    if (filteredPuntuales.length > 0) {
      g.push({ key: '__puntuales__', label: 'Servicios puntuales', color: null, items: filteredPuntuales, puntual: true });
    }
    return g;
  }, [filteredNormales, filteredPuntuales, categorias]);
  const profColor = profSelData?.color;

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: -0.2, color: T.text }}>Servicios del catalogo</h2>
          <div style={{ fontSize: 12, color: T.textSecondary, marginTop: 4 }}>
            {services.length} servicios -- agrupados por categoria
          </div>
        </div>
        {!profId && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {isOwnerUser && (
              <Btn variant="soft" size="md" icon="pricetag-outline" onClick={onManageCategorias}>
                Gestionar categorias
              </Btn>
            )}
            {onOpenTecnificarIA && (
              <Btn variant="soft" size="md" icon="flash" onClick={onOpenTecnificarIA}>
                ⚡ Técnificar Catálogo
              </Btn>
            )}
            {onOpenImportarIA && (
              <button
                onClick={onOpenImportarIA}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 14px',
                  borderRadius: 10,
                  background: 'linear-gradient(135deg, #f4501e 0%, #ff7043 100%)',
                  color: '#ffffff',
                  border: 'none',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(244, 80, 30, 0.25)',
                  transition: 'transform 0.15s ease',
                }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(-1px)'; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(0)'; }}
              >
                ✨ Migración Mágica con IA
              </button>
            )}
            <Btn variant="primary" size="md" icon="plus"
              onClick={() => onEdit({ nombre: '', precio: 0, duracion_activa_min: 30, categoria_id: null })}>
              Nuevo servicio
            </Btn>
          </div>
        )}
      </div>

      {/* Banner de Técnificación inteligente si hay servicios sin reposo */}
      {sinReposoCount > 0 && !profId && onOpenTecnificarIA && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            padding: '12px 16px',
            borderRadius: 14,
            marginBottom: 16,
            background: 'linear-gradient(135deg, rgba(244,80,30,0.08) 0%, rgba(255,112,67,0.03) 100%)',
            border: '1px solid rgba(244,80,30,0.2)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ fontSize: 20 }}>⚡</div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>
                {sinReposoCount} servicio{sinReposoCount > 1 ? 's' : ''} sin tiempos de reposo configurados
              </div>
              <div style={{ fontSize: 11.5, color: T.textSecondary, marginTop: 2 }}>
                Declara la química de color y tiempos de espera para doblar citas y aprovechar huecos muertos.
              </div>
            </div>
          </div>
          <Btn variant="primary" size="sm" icon="flash" onClick={onOpenTecnificarIA}>
            Técnificar con IA
          </Btn>
        </div>
      )}

      {/* Scope selector */}
      {profesionales.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          <ScopeChip label="Todos" active={profId === null} onClick={() => setProfId(null)} icon="list" />
          {profesionales.map(p => {
            const badge = allOverrides.filter(o => o.professional_id === p.id).length;
            return (
              <ScopeChip key={p.id} label={p.nombre} active={profId === p.id}
                color={p.color} badge={badge} initials={p.nombre.substring(0, 2).toUpperCase()}
                onClick={() => setProfId(p.id)} />
            );
          })}
        </div>
      )}

      {/* Search */}
      <div style={{ marginBottom: 16 }}>
        <STextInput value={search} onChange={setSearch} placeholder="Buscar servicio..." width={300} leadingIcon="search" />
      </div>

      {/* Scope help card */}
      {profSelData && (
        <div style={{ background: `${profSelData.color}0d`, border: `1px solid ${profSelData.color}33`, borderRadius: 14, padding: 16, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <div style={{
              width: 32, height: 32, borderRadius: 8, flexShrink: 0,
              background: `linear-gradient(135deg, ${profSelData.color}cc, ${profSelData.color})`,
              display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700, color: '#fff',
            }}>
              {profSelData.nombre.substring(0, 2).toUpperCase()}
            </div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{profSelData.nombre}</div>
              <div style={{ fontSize: 11, color: T.textSecondary }}>Modo personalizacion activo</div>
            </div>
          </div>
          <div style={{ fontSize: 11, color: T.textSecondary, lineHeight: 1.6 }}>
            Los cambios solo afectan a <span style={{ color: profSelData.color, fontWeight: 600 }}>{profSelData.nombre}</span>. El catalogo global no se modifica.
          </div>
        </div>
      )}

      {/* Service list */}
      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '40px 20px', color: T.textSecondary }}>
          <div style={{ fontSize: 14, marginBottom: 8 }}>No hay servicios todavia</div>
          <div style={{ fontSize: 12 }}>Crea tu primer servicio para empezar</div>
        </div>
      ) : (
        grupos.map((grupo, iGrupo) => {
          const grupoColor = grupo.puntual ? '#f59e0b' : grupo.color ? categoryColorHex(grupo.color) : T.textTertiary;
          return (
          // El primer grupo es lo que enfoca el recorrido guiado en esta pestana
          // (`data-demo-config`): filas con su duracion y su precio, que es de lo
          // que habla el paso. Sin esta marca se cogia la primera cabecera de
          // seccion del panel, que aqui es "Lo que se suele anadir".
          <div key={grupo.key} {...(iGrupo === 0 ? { 'data-demo-config': 'servicios' } : {})} style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 10, letterSpacing: 1.5, color: grupoColor, textTransform: 'uppercase', fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
              {grupo.color && <span style={{ width: 7, height: 7, borderRadius: 999, background: grupoColor, flexShrink: 0 }} />}
              <span>{grupo.label}</span>
              <div style={{ flex: 1, height: 1, background: grupo.puntual ? 'rgba(245,158,11,0.3)' : T.border }} />
              <span>{grupo.items.length}</span>
            </div>
            {grupo.puntual && (
              <div style={{ fontSize: 11, color: T.textSecondary, lineHeight: 1.5, marginTop: -2, marginBottom: 8 }}>
                Servicios rapidos creados al vuelo desde una cita para casos extraordinarios. Puedes editarlos o eliminarlos.
              </div>
            )}
            <div style={{ background: T.bgCard, border: `1px solid ${grupo.puntual ? 'rgba(245,158,11,0.3)' : T.border}`, borderRadius: 14, overflow: 'hidden' }}>
              {grupo.items.map((s, i, arr) => {
                const ov = s.id ? getOverride(s.id) : undefined;
                const catalogDur = (s.duracion_activa_min || s.duracion || 0) + (s.duracion_espera_min || 0) + (s.duracion_activa_extra_min || 0);
                const ovActiva = profId && ov?.duracion != null ? ov.duracion : (s.duracion_activa_min || s.duracion || 0);
                const ovEspera = profId && ov?.duracion_espera_min != null ? ov.duracion_espera_min : s.duracion_espera_min || 0;
                const ovExtra = profId && ov?.duracion_activa_extra_min != null ? ov.duracion_activa_extra_min : s.duracion_activa_extra_min || 0;
                const efectivoDur = profId && ov ? (ovActiva + ovEspera + ovExtra) : catalogDur;
                const durChanged = profId && ov && efectivoDur !== catalogDur;
                const efectivoPrecio = (profId && ov?.precio != null) ? ov.precio : s.precio;
                const activoEfectivo = (profId && ov?.activo != null) ? ov.activo : (s.activo !== false);
                const hasOv = !!ov;

                return (
                  <>
                    <div
                      key={s.id}
                      style={(isMobile || isTablet)
                        ? { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '12px 14px', borderBottom: expandedDur === s.id ? 'none' : (i < arr.length - 1 ? `1px solid ${T.border}` : 'none'), transition: 'background 0.2s' }
                        : { display: 'grid', gridTemplateColumns: '1fr 110px 110px 110px 80px', padding: '14px 16px', alignItems: 'center', borderBottom: expandedDur === s.id ? 'none' : (i < arr.length - 1 ? `1px solid ${T.border}` : 'none'), transition: 'background 0.2s' }}
                      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(244,80,30,0.04)'; }}
                      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
                    >

                    {/* Nombre (en movil ocupa su propia linea completa) */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, ...(isMobile ? { flexBasis: '100%' } : {}) }}>
                      {profId && hasOv && (
                        <div style={{ width: 6, height: 6, borderRadius: 999, flexShrink: 0, background: profColor, boxShadow: `0 0 8px ${profColor}` }} />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: T.text, display: 'flex', alignItems: 'center', gap: 8 }}>
                          {s.nombre}
                          {!profId && s.id && variantCounts[s.id] > 0 && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, borderRadius: 6, background: 'rgba(244,80,30,0.18)', border: `1px solid rgba(244,80,30,0.4)`, fontSize: 10, fontWeight: 700, color: T.primaryHi, flexShrink: 0 }}>
                              {variantCounts[s.id]}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Duracion */}
                    <div
                      style={{
                        display: 'flex', flexDirection: 'column', gap: 1,
                        cursor: profId ? 'pointer' : 'default',
                        padding: '4px 8px',
                        borderRadius: 6,
                        transition: 'background 0.15s',
                      }}
                      onMouseEnter={e => profId && (e.currentTarget.style.background = 'rgba(244,80,30,0.08)')}
                      onMouseLeave={e => profId && (e.currentTarget.style.background = 'transparent')}
                      onClick={() => profId && s.id && setExpandedDur(expandedDur === s.id ? null : s.id)}
                    >
                      {durChanged ? (
                        <>
                          <span style={{ fontSize: 12, color: profColor, fontWeight: 600 }}>{efectivoDur} min</span>
                          <span style={{ fontSize: 10, color: T.textTertiary, textDecoration: 'line-through' }}>{catalogDur} min</span>
                        </>
                      ) : (
                        <span style={{ fontSize: 12, color: T.textSecondary }}>{catalogDur} min</span>
                      )}
                    </div>

                    {/* Precio */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                      {(() => {
                        // If profesional selected, check for override, then category pricing
                        if (profId && profSelData?.categoria) {
                          // 1. Check override
                          if (ov?.precio != null) {
                            return (
                              <>
                                <span style={{ fontSize: 13, color: profColor, fontWeight: 700 }}>{Number(ov.precio).toFixed(0)} EUR</span>
                                <span style={{ fontSize: 10, color: T.textTertiary, textDecoration: 'line-through' }}>{s.precio} EUR</span>
                              </>
                            );
                          }
                          // 2. Check category pricing
                          const catPrice = catPricing[s.id!]?.[profSelData.categoria];
                          if (catPrice != null) {
                            return (
                              <>
                                <span style={{ fontSize: 13, color: profColor, fontWeight: 700 }}>{Number(catPrice).toFixed(0)} EUR</span>
                                <span style={{ fontSize: 10, color: T.textTertiary, textDecoration: 'line-through' }}>{s.precio} EUR</span>
                              </>
                            );
                          }
                        }
                        // Default: show base price
                        return <span style={{ fontSize: 13, fontWeight: 700, color: T.success }}>{s.precio} EUR</span>;
                      })()}
                    </div>

                    {/* Toggle */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Toggle
                        on={activoEfectivo !== false}
                        onChange={() => {
                          if (profId && s.id) onSaveOverride(s.id, { activo: !activoEfectivo });
                          else if (!profId) onToggle(s);
                        }}
                      />
                      <span style={{ fontSize: 11, color: activoEfectivo ? T.success : T.textSecondary, fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {activoEfectivo ? 'Activo' : (profId ? 'No lo hace' : 'Inactivo')}
                      </span>
                    </div>

                    {/* Acciones (en movil, al final de la segunda linea) */}
                    <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end', alignItems: 'center', ...(isMobile ? { marginLeft: 'auto' } : {}) }}>
                      {movingServiceId === s.id ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <SSelect 
                            value={s.categoria_id || '__null__'} 
                            onChange={v => {
                              const val = v === '__null__' ? null : String(v);
                              onMoveCategory(s.id!, val).then(() => setMovingServiceId(null));
                            }}
                            options={[
                              { value: '__null__', label: 'Sin categoria' },
                              ...categorias.map(c => ({ value: c.id, label: c.nombre }))
                            ]}
                            width={130}
                          />
                          <IconBtn icon="x" size={28} onClick={() => setMovingServiceId(null)} title="Cancelar" />
                        </div>
                      ) : (
                        <>
                          {!profId && <IconBtn icon="folder" size={28} onClick={() => setMovingServiceId(s.id!)} title="Mover de categoria" />}
                          <IconBtn icon="edit" size={28} onClick={() => onEdit(s)} title="Editar" />
                          {profId ? (
                            hasOv && <IconBtn icon="x" size={28} tone="primary" onClick={() => s.id && onResetOverride(s.id)} title="Restablecer a catalogo" />
                          ) : (
                            <IconBtn icon="trash" size={28} tone="danger" onClick={() => s.id && onDelete(s.id)} title="Eliminar" />
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Expanded duration editor */}
                  {expandedDur === s.id && profId && s.id && (() => {
                    const dp = duracionesProf.find(d => d.servicio_id === s.id && d.profesional_id === profId);
                    const catActiva = s.duracion_activa_min || 30;
                    const catEspera = s.duracion_espera_min || 0;
                    const catExtra = s.duracion_activa_extra_min || 0;
                    const effActiva = dp ? dp.duracion_activa_min : catActiva;
                    const effEspera = dp ? dp.duracion_espera_min : catEspera;
                    const effExtra = dp ? dp.duracion_activa_extra_min : catExtra;

                    return (
                      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0,1fr) minmax(0,1fr)' : '1fr 1fr 1fr auto', gap: 8, padding: '10px 16px', background: T.bg, borderBottom: `1px solid ${T.border}` }}>
                        <div>
                          <div style={{ fontSize: 10, color: T.textTertiary, fontWeight: 600, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 1 }}>ACTIVA</div>
                          <NumberInput value={effActiva} onChange={v => onSaveDurProf(s.id!, profId, 'duracion_activa_min', typeof v === 'number' ? v : parseInt(String(v), 10))} unit="min" step={1} />
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: T.textTertiary, fontWeight: 600, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 1 }}>ESPERA</div>
                          <NumberInput value={effEspera} onChange={v => onSaveDurProf(s.id!, profId, 'duracion_espera_min', typeof v === 'number' ? v : parseInt(String(v), 10))} unit="min" step={1} />
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: T.textTertiary, fontWeight: 600, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 1 }}>EXTRA</div>
                          <NumberInput value={effExtra} onChange={v => onSaveDurProf(s.id!, profId, 'duracion_activa_extra_min', typeof v === 'number' ? v : parseInt(String(v), 10))} unit="min" step={1} />
                        </div>
                        <div style={{ alignSelf: 'flex-end' }}>
                          {dp && <IconBtn icon="x" size={28} tone="danger" onClick={() => onResetDurProf(s.id!, profId)} title="Restablecer" />}
                        </div>
                      </div>
                    );
                  })()}
                </>
              );
              })}
            </div>
          </div>
          );
        })
      )}
    </>
  );
}

// ===========================================================================
// Tab: Agenda
// ===========================================================================

function TabAgenda({ config, setC, bloqueoCounts }: {
  config: ConfigState; setC: (k: keyof ConfigState, v: any) => void;
  bloqueoCounts: Record<string, number>;
}) {
  return (
    <>
      <Section title="Reservas y antelacion" desc="Como y con cuanta antelacion se pueden crear, mover o cancelar citas.">
        <FieldRow label="Antelacion minima global" hint="Tiempo previo a una cita necesario para que un cliente pueda reservarla. Los servicios pueden tener su propia antelacion.">
          <NumberInput value={config.antelacionGlobal} onChange={v => setC('antelacionGlobal', v)} unit="min" step={15} max={2880} />
        </FieldRow>
        <FieldRow label="Antelacion maxima" hint="Hasta cuantos dias en el futuro puede reservarse una cita.">
          <NumberInput value={config.antelacionMax} onChange={v => setC('antelacionMax', v)} unit="dias" max={365} />
        </FieldRow>
        <FieldRow label="Permitir reservas el mismo dia" hint="Si esta desactivado, hoy nunca aparece como opcion al reservar online.">
          <Toggle on={config.permitirMismoDia} onChange={v => setC('permitirMismoDia', v)}
            label={config.permitirMismoDia ? 'Permitido' : 'Bloqueado'} />
        </FieldRow>
        <FieldRow label="Solapamiento de citas" hint="Permitir o bloquear que dos citas se monten en el mismo profesional. Util para servicios encadenados con reposo.">
          <Segmented value={config.solapamiento} onChange={v => setC('solapamiento', v)} options={[
            { value: 'nunca', label: 'Nunca' },
            { value: 'reposo', label: 'Solo en reposo' },
            { value: 'siempre', label: 'Sin restriccion' },
          ]} />
        </FieldRow>
      </Section>

      <Section title="Confirmacion de citas" desc="Como pasa una cita de estado pendiente a confirmada cuando entra por la web publica o por WhatsApp.">
        <FieldRow label="Modo de confirmacion" hint={config.confirmacionModo === 'auto'
          ? 'Las citas entran ya confirmadas. Recomendado si tu equipo no quiere revisar manualmente.'
          : 'Las citas entran como pendientes y un miembro del equipo debe confirmarlas desde la agenda.'}>
          <Segmented value={config.confirmacionModo} onChange={v => setC('confirmacionModo', v)} options={[
            { value: 'auto', label: 'Automatica' },
            { value: 'manual', label: 'Manual' },
          ]} />
        </FieldRow>
        <FieldRow label="Tiempo maximo sin confirmar" hint="Si una cita pendiente lleva demasiado tiempo sin confirmarse, se marca como caducada y libera el hueco."
          disabled={config.confirmacionModo === 'auto'}>
          <NumberInput disabled={config.confirmacionModo === 'auto'} value={config.confirmacionTimeout} onChange={v => setC('confirmacionTimeout', v)} unit="min" step={15} max={1440} />
        </FieldRow>
        <FieldRow label="Avisar al equipo en pendientes nuevas" hint="Una notificacion interna cuando entra una cita pendiente de confirmacion.">
          <Toggle on={config.confirmacionNotificar} onChange={v => setC('confirmacionNotificar', v)} disabled={config.confirmacionModo === 'auto'} />
        </FieldRow>
      </Section>

      <Section title="Cierre de citas" desc="Como se marcan las citas como completadas cuando terminan.">
        <FieldRow label="Marcar completadas manualmente" hint="Activado: cada cita tiene un boton en la agenda para marcarla como completada a mano. Desactivado: las citas se completan solas al terminar y se oculta ese boton.">
          <Toggle on={config.completarManual} onChange={v => setC('completarManual', v)}
            label={config.completarManual ? 'Manual' : 'Automatico'} />
        </FieldRow>
      </Section>

      <Section title="No-show y retrasos" desc="Que hace la agenda cuando una cliente no aparece o llega tarde. La cita pasa a un estado especial que afecta a los informes.">
        <FieldRow label="Tiempo para marcar no-show" hint="Minutos desde la hora prevista de la cita antes de marcarla automaticamente como no presentada.">
          <NumberInput value={config.noShowGrace} onChange={v => setC('noShowGrace', v)} unit="min" min={5} max={120} step={5} />
        </FieldRow>
        <FieldRow label="Tiempo de gracia para retraso" hint="Cuantos minutos esperar antes de mostrar opciones de reorganizacion (mover, acortar, derivar a otro profesional).">
          <NumberInput value={config.retrasoGrace} onChange={v => setC('retrasoGrace', v)} unit="min" min={0} max={60} step={5} />
        </FieldRow>
        <FieldRow label="Mostrar contador en cita" hint="Un contador visible en la cita cuando supera la hora de inicio sin check-in.">
          <Toggle on={config.contadorRetraso} onChange={v => setC('contadorRetraso', v)} />
        </FieldRow>
        <FieldRow label="Recolocacion por retraso" hint="Activa el boton 'Marcar retraso' en las citas: recalcula y propone como recolocar el resto del dia del profesional, absorbiendo los huecos.">
          <Toggle on={config.recolocarRetraso} onChange={v => setC('recolocarRetraso', v)} />
        </FieldRow>
      </Section>

      <Section title="Tiempos muertos y reposo" desc="Reglas para servicios que tienen un periodo de espera (color, decoloracion, keratina) en el que el profesional queda libre.">
        <FieldRow label="Margen de seguridad para reposo" hint="Tiempo extra que se anade antes de que se cumpla el reposo para reservar al cliente con margen.">
          <NumberInput value={config.reposoMargen} onChange={v => setC('reposoMargen', v)} unit="min" min={0} max={30} step={1} />
        </FieldRow>
        <FieldRow label="Alertar en exceso de reposos simultaneos" hint="Avisa al equipo si un profesional tiene mas de N clientes en reposo a la vez. Evita cuellos de botella.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Toggle on={config.alertaReposo} onChange={v => setC('alertaReposo', v)} />
            <span style={{ fontSize: 11.5, color: T.textSecondary }}>Umbral</span>
            <NumberInput value={config.alertaReposoUmbral} onChange={v => setC('alertaReposoUmbral', v)} unit="reposos" min={2} max={10} step={1} disabled={!config.alertaReposo} width={130} />
          </div>
        </FieldRow>
        <FieldRow label="Permitir aprovechar reposo en otra cliente" hint="Sugerir automaticamente huecos productivos durante un reposo (servicios cortos como flequillo o brushing).">
          <Toggle on={config.aprovecharReposo} onChange={v => setC('aprovecharReposo', v)} />
        </FieldRow>
      </Section>

      <Section title="Inteligencia Artificial (Chispa OS)" desc="Tu asistente inteligente integrado nativamente en todo el sistema.">
        <div style={{ padding: 16, background: T.bgCardHi, borderRadius: 12, border: `1px solid ${T.borderHi}` }}>
          <p style={{ margin: 0, fontSize: 13, color: T.textSecondary, lineHeight: 1.5 }}>
            <strong style={{ color: T.text }}>El asistente Chispa IA está siempre activo.</strong><br/>
            Analiza tu rendimiento, asiste en recepción, optimiza tu agenda y genera borradores de respuestas automáticas para las reseñas.
          </p>
        </div>
      </Section>

      <Section title="Bloqueos y descansos" desc="Vacaciones, formaciones y reuniones. Se gestionan en la pantalla de Equipo.">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 4 }}>
          {[
            { l: 'Vacaciones', c: '#10b981', k: 'vacaciones' },
            { l: 'Formacion',  c: '#c0260a', k: 'formacion' },
            { l: 'Baja',       c: '#ef4444', k: 'baja' },
            { l: 'Reunion',    c: '#3b82f6', k: 'reunion' },
            { l: 'Descanso',   c: '#f59e0b', k: 'descanso' },
          ].map(b => (
            <div key={b.l} style={{
              padding: '10px 12px', background: T.bg, border: `1px solid ${T.border}`, borderRadius: 10,
              display: 'flex', alignItems: 'center', gap: 10,
            }}>
              <span style={{ width: 8, height: 8, borderRadius: 999, background: b.c }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{b.l}</div>
                <div style={{ fontSize: 10.5, color: T.textTertiary, marginTop: 1 }}>{bloqueoCounts[b.k] || 0} activos</div>
              </div>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}

// ===========================================================================
// Tab: Comisiones
// ===========================================================================

function TabComisiones({ config, setC, profesionales, comisionesProf, setComisionesProf }: {
  config: ConfigState; setC: (k: keyof ConfigState, v: any) => void;
  profesionales: any[];
  comisionesProf: Record<string, number>; setComisionesProf: (v: Record<string, number>) => void;
}) {
  // En movil la tabla '1fr 130px 110px 80px' aplastaba el nombre: se oculta la
  // columna Rol y las demas pasan a auto.
  const { isMobile } = useResponsive();
  const gridCols = isMobile ? 'minmax(0,1fr) auto auto' : '1fr 130px 110px 80px';
  const setProfCom = (id: string, val: number) => {
    setComisionesProf({ ...comisionesProf, [id]: val });
  };
  const resetProf = (id: string) => {
    const next = { ...comisionesProf };
    delete next[id];
    setComisionesProf(next);
  };

  return (
    <>
      <Section title="Comisiones por defecto" desc="Porcentaje que aplica a cada profesional sobre los servicios cobrados. Se usa en los informes de Equipo. Puedes definir un valor distinto por profesional mas abajo.">
        <FieldRow label="Porcentaje base" hint="Aplica a todos los profesionales que no tienen un porcentaje personalizado.">
          <NumberInput value={config.comisionBase} onChange={v => setC('comisionBase', v)} unit="%" min={0} max={100} step={1} />
        </FieldRow>
        <FieldRow label="Base de calculo" hint="Sobre que importe se calcula la comision.">
          <Segmented value={config.comisionBaseImporte} onChange={v => setC('comisionBaseImporte', v)} options={[
            { value: 'bruto', label: 'Sobre bruto' },
            { value: 'neto', label: 'Sin IVA' },
          ]} />
        </FieldRow>
        <FieldRow label="Incluir add-ons" hint="Si los complementos opcionales tambien suman a la base de comision.">
          <Toggle on={config.comisionAddons} onChange={v => setC('comisionAddons', v)} />
        </FieldRow>
        <FieldRow label="Incluir propinas" hint="Activar si las propinas registradas en checkout cuentan para la comision.">
          <Toggle on={config.comisionPropinas} onChange={v => setC('comisionPropinas', v)} />
        </FieldRow>
        <FieldRow label="Periodo de liquidacion" hint="Periodicidad de cierre de comisiones. Define el rango de los informes mensuales y quincenales.">
          <Segmented value={config.comisionPeriodo} onChange={v => setC('comisionPeriodo', v)} options={[
            { value: 'semanal', label: 'Semanal' },
            { value: 'quincenal', label: 'Quincenal' },
            { value: 'mensual', label: 'Mensual' },
          ]} />
        </FieldRow>
      </Section>

      <Section title="Mi jornada — panel del profesional" desc="Cada profesional tiene una pagina 'Mi jornada' donde ficha y sigue su actividad (citas, horas, tintes). Define que datos de dinero ve de si mismo. La direccion y el propietario siempre lo ven todo.">
        <FieldRow label="Mostrar importes" hint="Si el profesional ve lo que ha cobrado, propinas y ticket medio de su propia actividad.">
          <Toggle on={config.mi_jornada_mostrar_importes} onChange={v => setC('mi_jornada_mostrar_importes', v)} />
        </FieldRow>
        <FieldRow label="Mostrar comision estimada" hint="Si ademas ve una estimacion de su comision (segun su porcentaje). Dato sensible: desactivado por defecto.">
          <Toggle on={config.mi_jornada_mostrar_comision} onChange={v => setC('mi_jornada_mostrar_comision', v)} />
        </FieldRow>
      </Section>

      <Section
        title="Control horario"
        desc="El registro de jornada es obligatorio para todas las empresas con personal (art. 34.9 del Estatuto de los Trabajadores). Mecha lo lleva solo: guarda cada entrada, salida y pausa con la hora del servidor, no deja editarlas ni borrarlas, y las conserva cuatro años. El registro completo se descarga desde Informes > Control horario, y cada profesional puede descargar el suyo desde Mi jornada."
      >
        <FieldRow label="Recordar fichar al entrar" hint="Al abrir la aplicacion, a quien no haya fichado la entrada se le muestra un aviso con el boton de fichar. No impide trabajar.">
          <Toggle on={config.control_horario_exigir_fichaje} onChange={v => setC('control_horario_exigir_fichaje', v)} />
        </FieldRow>
        <FieldRow label="Exigir fichar para poder trabajar" hint="Ademas del aviso, bloquea el resto de la aplicacion hasta fichar la entrada. Siempre se puede acceder a 'Mi jornada' para consultar el propio registro, porque ese acceso no se puede condicionar. Actívalo solo si tu organizacion lo necesita: la ley obliga a registrar la jornada, no a bloquear el software.">
          <Toggle
            on={config.control_horario_bloquear}
            onChange={v => setC('control_horario_bloquear', v)}
          />
        </FieldRow>
        <FieldRow label="Jornada semanal de referencia" hint="Horas semanales del convenio o del contrato tipo. Se usa como referencia en los informes de control horario.">
          <NumberInput value={config.control_horario_jornada_semanal} onChange={v => setC('control_horario_jornada_semanal', v)} unit="h" min={1} max={60} step={0.5} />
        </FieldRow>
        <FieldRow label="Zona horaria del centro" hint="Determina a que dia pertenece cada fichaje y como se totaliza la jornada.">
          <Segmented value={config.control_horario_zona} onChange={v => setC('control_horario_zona', v)} options={[
            { value: 'Europe/Madrid', label: 'Peninsula y Baleares' },
            { value: 'Atlantic/Canary', label: 'Canarias' },
          ]} />
        </FieldRow>
      </Section>

      <Section
        title="Comision por profesional"
        desc="Sobrescribe el porcentaje base para profesionales concretos. Los que estan sin override usan el valor base."
        action={
          <span style={{ fontSize: 11, color: T.textTertiary }}>
            {Object.keys(comisionesProf).length} con override -- {profesionales.length - Object.keys(comisionesProf).length} usan base
          </span>
        }
      >
        <div style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: 12, overflow: 'hidden' }}>
          {/* Header */}
          <div style={{
            display: 'grid', gridTemplateColumns: gridCols,
            padding: '10px 14px', borderBottom: `1px solid ${T.border}`,
            fontSize: 10, letterSpacing: 1.2, color: T.textTertiary, fontWeight: 700, textTransform: 'uppercase',
          }}>
            <div>Profesional</div>
            {!isMobile && <div>Rol</div>}
            <div style={{ textAlign: 'center' }}>Comision</div>
            <div style={{ textAlign: 'right' }} />
          </div>
          {/* Rows */}
          {profesionales.map(p => {
            const ov = comisionesProf[p.id];
            const effective = ov ?? config.comisionBase;
            return (
              <div key={p.id} style={{
                display: 'grid', gridTemplateColumns: gridCols,
                alignItems: 'center', padding: '12px 14px',
                borderBottom: `1px solid ${T.border}`,
                transition: 'background .15s',
              }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(148,163,184,0.04)'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: 999,
                    background: `linear-gradient(135deg, ${p.color}cc, ${p.color})`,
                    color: '#fff', fontSize: 11, fontWeight: 700,
                    display: 'grid', placeItems: 'center',
                  }}>{p.nombre.split(' ').map((w: string) => w[0]).slice(0, 2).join('')}</div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: T.text }}>{p.nombre}</div>
                    {ov != null && <div style={{ fontSize: 10.5, color: p.color, marginTop: 1, fontWeight: 600 }}>override activo</div>}
                  </div>
                </div>

                {!isMobile && <div style={{ fontSize: 11.5, color: T.textSecondary }}>{ROL_LABEL[p.categoria] || p.categoria || '--'}</div>}

                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <CommissionEditor value={effective} isOverride={ov != null} accent={p.color}
                    onChange={v => setProfCom(p.id, v)} />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  {ov != null && (
                    <IconBtn icon="x" size={26} tone="primary" title="Volver al valor base" onClick={() => resetProf(p.id)} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Bonus y excepciones" desc="Reglas adicionales para incentivar venta de producto, servicios estrella o cumplimiento de objetivos.">
        <FieldRow label="Bonus por venta de producto" hint="Porcentaje adicional aplicado solo a productos fisicos vendidos en checkout.">
          <NumberInput value={config.bonusProducto} onChange={v => setC('bonusProducto', v)} unit="%" min={0} max={50} step={1} />
        </FieldRow>
        <FieldRow label="Bonus por objetivo mensual" hint="Pago extra cuando un profesional supera su objetivo de facturacion mensual.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Toggle on={config.bonusObjetivo} onChange={v => setC('bonusObjetivo', v)} />
            <NumberInput value={config.bonusObjetivoImporte} onChange={v => setC('bonusObjetivoImporte', v)} unit="EUR" min={0} max={2000} step={25} disabled={!config.bonusObjetivo} />
          </div>
        </FieldRow>
        <FieldRow label="Comision doble en servicios estrella" hint="Marcar servicios concretos del catalogo como 'estrella' y aplicarles doble comision.">
          <Toggle on={config.bonusEstrella} onChange={v => setC('bonusEstrella', v)} />
        </FieldRow>
      </Section>
    </>
  );
}

// ---------------------------------------------------------------------------
// CommissionEditor inline
// ---------------------------------------------------------------------------

function CommissionEditor({ value, isOverride, accent, onChange }: {
  value: number; isOverride: boolean; accent: string; onChange: (v: number) => void;
}) {
  const [v, setV] = useState(String(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => setV(String(value)), [value]);
  const commit = () => {
    const num = v === '' ? 0 : Number(v);
    onChange(Math.max(0, Math.min(100, num)));
  };
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      padding: '4px 10px', borderRadius: 8,
      background: focus ? T.bg : 'transparent',
      border: `1px solid ${focus ? (accent || T.primary) : 'transparent'}`,
      minWidth: 88, justifyContent: 'center',
    }}>
      <input value={v} onChange={e => setV(e.target.value)}
        onFocus={() => setFocus(true)} onBlur={() => { setFocus(false); commit(); }}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        style={{
          width: 36, background: 'transparent', border: 'none', outline: 'none',
          color: isOverride ? accent : T.text, fontSize: 14, fontWeight: isOverride ? 700 : 600,
          textAlign: 'right', fontFamily: 'ui-monospace, monospace',
        }} />
      <span style={{ fontSize: 11, color: isOverride ? accent : T.textTertiary, fontWeight: 700 }}>%</span>
    </div>
  );
}

// ===========================================================================
// Plantillas reutilizables
// ===========================================================================

function TabPlantillas({ config, setC }: { config: ConfigState; setC: (k: keyof ConfigState, v: any) => void }) {
  const [nuevaAlergia, setNuevaAlergia] = useState('');

  const addAlergia = () => {
    const v = nuevaAlergia.trim();
    if (!v) return;
    const exists = (config.catalogoAlergias || []).some(a => a.toLowerCase() === v.toLowerCase());
    if (!exists) setC('catalogoAlergias', [...(config.catalogoAlergias || []), v]);
    setNuevaAlergia('');
  };
  const removeAlergia = (i: number) => {
    setC('catalogoAlergias', (config.catalogoAlergias || []).filter((_, idx) => idx !== i));
  };

  return (
    <>
      <Section
        title="Alergias frecuentes"
        desc="Etiquetas que apareceran como acceso rapido al registrar alergias de un cliente. Recuerda guardar los cambios."
        action={<Badge>{(config.catalogoAlergias || []).length}</Badge>}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {(config.catalogoAlergias || []).length === 0 && (
            <span style={{ fontSize: 12, color: T.textTer }}>Aun no has anadido ninguna alergia frecuente.</span>
          )}
          {(config.catalogoAlergias || []).map((a, i) => (
            <span key={`${a}-${i}`} style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '6px 8px 6px 12px', borderRadius: 999,
              background: 'rgba(226,59,52,0.10)', border: `1px solid rgba(226,59,52,0.28)`,
              color: T.danger, fontSize: 12, fontWeight: 600,
            }}>
              {a}
              <button
                className="m-btn-danger"
                onClick={() => removeAlergia(i)}
                title="Quitar"
                style={{ display: 'grid', placeItems: 'center', width: 18, height: 18, borderRadius: 999, border: 'none', background: 'rgba(226,59,52,0.16)', color: T.danger, cursor: 'pointer', padding: 0 }}
              >
                <SettingsIcon name="x" size={11} color={T.danger} />
              </button>
            </span>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <STextInput value={nuevaAlergia} onChange={setNuevaAlergia} placeholder="Anadir alergia frecuente (ej. Tinte oscuro)" width={320} />
          <Btn variant="soft" icon="plus" onClick={addAlergia}>Anadir</Btn>
        </div>
      </Section>

      {/* El recorrido enfoca AQUI en esta pestana: el paso se llama "plantillas
          de notas y fórmulas" y sin la marca cogia la primera seccion del panel,
          que son las etiquetas de alergias — ni notas ni formulas. Solo este
          bloque, no los dos: envolviendo los dos el foco medía 1100x530 sobre un
          marco de 614 y dejaba de ser un foco. */}
      <div data-demo-config="plantillas">
      <PlantillaEditor
        title="Formulas guardadas"
        desc="Presets de color/quimica que tu equipo podra reutilizar al crear una ficha tecnica."
        items={config.plantillasFormula || []}
        onChange={(v) => setC('plantillasFormula', v)}
        placeholderNombre="Nombre (ej. Cobrizo intenso)"
        placeholderTexto="Formula (ej. Igora 7-77 + 8-77 a partes iguales, oxidante 20 vol, 35 min)"
      />
      </div>

      <PlantillaEditor
        title="Plantillas de notas e historial"
        desc="Textos recurrentes para anotar en la ficha del cliente sin tener que reescribirlos."
        items={config.plantillasNota || []}
        onChange={(v) => setC('plantillasNota', v)}
        placeholderNombre="Nombre (ej. Cuero sensible)"
        placeholderTexto="Nota (ej. Aplicar proteccion en el contorno. Evitar amoniaco.)"
      />
    </>
  );
}

function PlantillaEditor({ title, desc, items, onChange, placeholderNombre, placeholderTexto }: {
  title: string;
  desc: string;
  items: PlantillaTexto[];
  onChange: (v: PlantillaTexto[]) => void;
  placeholderNombre: string;
  placeholderTexto: string;
}) {
  const [nombre, setNombre] = useState('');
  const [texto, setTexto] = useState('');

  const add = () => {
    const n = nombre.trim();
    const t = texto.trim();
    if (!n || !t) return;
    onChange([...items, { nombre: n, texto: t }]);
    setNombre('');
    setTexto('');
  };
  const remove = (i: number) => onChange(items.filter((_, idx) => idx !== i));
  const update = (i: number, key: keyof PlantillaTexto, val: string) =>
    onChange(items.map((it, idx) => (idx === i ? { ...it, [key]: val } : it)));

  const taStyle: any = {
    width: '100%', minHeight: 60, padding: '8px 10px',
    background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9,
    color: T.text, fontSize: 12.5, fontFamily: 'inherit', outline: 'none',
    resize: 'vertical', boxSizing: 'border-box', lineHeight: 1.5,
  };

  return (
    <Section title={title} desc={desc} action={<Badge>{items.length}</Badge>}>
      {items.length === 0 && (
        <div style={{ fontSize: 12, color: T.textTer, marginBottom: 14 }}>Aun no has guardado ninguna plantilla.</div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
        {items.map((it, i) => (
          <div key={i} style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: 12, padding: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ flex: 1 }}>
                <STextInput value={it.nombre} onChange={(v) => update(i, 'nombre', v)} placeholder={placeholderNombre} />
              </div>
              <IconBtn icon="trash" tone="danger" onClick={() => remove(i)} title="Eliminar plantilla" />
            </div>
            <textarea value={it.texto} onChange={(e) => update(i, 'texto', e.target.value)} placeholder={placeholderTexto} style={taStyle} />
          </div>
        ))}
      </div>
      <div style={{ background: T.bgCardHi, border: `1px dashed ${T.borderHi}`, borderRadius: 12, padding: 12 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.textSec, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 }}>Nueva plantilla</div>
        <div style={{ marginBottom: 8 }}>
          <STextInput value={nombre} onChange={setNombre} placeholder={placeholderNombre} />
        </div>
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={placeholderTexto} style={taStyle} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          <Btn variant="soft" icon="plus" onClick={add} disabled={!nombre.trim() || !texto.trim()}>Guardar plantilla</Btn>
        </div>
      </div>
    </Section>
  );
}

// ===========================================================================
// Future tabs (disabled)
// ===========================================================================

function TabNotificaciones({ config, setC }: {
  config: ConfigState; setC: (k: keyof ConfigState, v: any) => void;
}) {
  return (
    <>
      <Section title="Avisos automaticos al cliente" desc="Que mensajes de WhatsApp envia el salon. El motor solo manda los que tengas activos aqui.">
        <FieldRow label="Confirmacion de cita" hint="Se envia al confirmarse la cita, con fecha, hora y enlace de gestion.">
          <Toggle on={config.notifConfirmacionActiva} onChange={v => setC('notifConfirmacionActiva', v)} />
        </FieldRow>
        <FieldRow label="Recordatorio previo" hint="Aviso antes de la cita para reducir olvidos y no-shows.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <Toggle on={config.notifRecordatorioActiva} onChange={v => setC('notifRecordatorioActiva', v)} />
            <NumberInput value={config.notifRecordatorioHoras} onChange={v => setC('notifRecordatorioHoras', v)}
              unit="h antes" min={1} max={72} step={1} width={150} disabled={!config.notifRecordatorioActiva} />
          </div>
        </FieldRow>
        <FieldRow label="Peticion de resena" hint="Tras la cita completada, invita a la clienta a dejar una resena.">
          <Toggle on={config.notifResenaActiva} onChange={v => setC('notifResenaActiva', v)} />
        </FieldRow>
        <FieldRow label="Enlace de pago de senal" hint="Si el servicio requiere senal, envia el enlace para pagarla y asegurar la reserva.">
          <Toggle on={config.notifSenalActiva} onChange={v => setC('notifSenalActiva', v)} />
        </FieldRow>
        <FieldRow label="Aviso de retraso" hint="Cuando reorganizas el dia por un retraso, avisa a los clientes afectados de su nueva hora. Al aplicar el retraso debes marcar la casilla 'avisar'.">
          <Toggle on={config.notifRetrasoActiva} onChange={v => setC('notifRetrasoActiva', v)} />
        </FieldRow>
        <FieldRow label="Felicitacion de cumpleanos" hint="El dia de su cumpleanos, felicita a la clienta por WhatsApp. Solo a clientas con fecha de nacimiento y telefono; una vez al ano.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <Toggle on={config.notifCumpleanosActiva} onChange={v => setC('notifCumpleanosActiva', v)} />
            <NumberInput value={config.notifCumpleanosDescuentoPct} onChange={v => setC('notifCumpleanosDescuentoPct', v)}
              unit="% descuento" min={0} max={100} step={5} width={170} disabled={!config.notifCumpleanosActiva} />
          </div>
        </FieldRow>
      </Section>

      <Section title="Horario sin envios (no molestar)" desc="En esta franja no se mandan recordatorios ni peticiones de resena; se entregan al salir de ella. Las confirmaciones, la senal y los avisos de retraso se envian siempre (son urgentes).">
        <FieldRow label="Activar horario sin envios" hint="Evita mensajes a horas intempestivas.">
          <Toggle on={config.notifNoMolestar} onChange={v => setC('notifNoMolestar', v)} />
        </FieldRow>
        <FieldRow label="Franja sin envios" hint="Desde / hasta, en hora local del salon.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <TimeInput value={config.notifNoMolestarInicio} onChange={v => setC('notifNoMolestarInicio', v)} disabled={!config.notifNoMolestar} />
            <span style={{ fontSize: 11, color: T.textTertiary }}>a</span>
            <TimeInput value={config.notifNoMolestarFin} onChange={v => setC('notifNoMolestarFin', v)} disabled={!config.notifNoMolestar} />
          </div>
        </FieldRow>
      </Section>

      <Section title="Lista de espera (avisos de hueco)" desc="Cuando se cancela una cita, ofrece el hueco automaticamente a los clientes de la lista de espera, uno a uno, reservandoselo un tiempo. Apagado: la lista funciona en manual (el equipo avisa a mano).">
        <FieldRow label="Ofrecer huecos automaticamente" hint="Avisa por WhatsApp al mejor candidato compatible cuando se libera un hueco.">
          <Toggle on={config.listaEsperaMatchingActivo} onChange={v => setC('listaEsperaMatchingActivo', v)} />
        </FieldRow>
        <FieldRow label="Ventana de respuesta" hint="Tiempo que tiene cada candidato para confirmar antes de pasar al siguiente.">
          <NumberInput value={config.listaEsperaVentanaMin} onChange={v => setC('listaEsperaVentanaMin', v)}
            unit="min" min={5} max={180} step={5} width={200} disabled={!config.listaEsperaMatchingActivo} />
        </FieldRow>
        <FieldRow label="Tiempo maximo de reserva del hueco" hint="Tope que el hueco se mantiene reservado mientras se recorre la lista.">
          <NumberInput value={config.listaEsperaMaxBloqueoHoras} onChange={v => setC('listaEsperaMaxBloqueoHoras', v)}
            unit="h" min={1} max={48} step={1} width={200} disabled={!config.listaEsperaMatchingActivo} />
        </FieldRow>
        <FieldRow label="El tope cuenta desde" hint="Si el maximo empieza en el primer aviso o se reinicia con cada nuevo candidato.">
          <SSelect width={200} value={config.listaEsperaDesbloqueoDesde} onChange={v => setC('listaEsperaDesbloqueoDesde', v)}
            disabled={!config.listaEsperaMatchingActivo} options={[
              { value: 'primer_aviso', label: 'El primer aviso' },
              { value: 'ultimo_aviso', label: 'El ultimo aviso' },
            ]} />
        </FieldRow>
        <FieldRow label="Antelacion minima del hueco" hint="No ofrecer automaticamente huecos a menos de estas horas vista.">
          <NumberInput value={config.listaEsperaAntelacionMinHoras} onChange={v => setC('listaEsperaAntelacionMinHoras', v)}
            unit="h" min={0} max={72} step={1} width={200} disabled={!config.listaEsperaMatchingActivo} />
        </FieldRow>
        <FieldRow label="La oferta pide senal" hint="Si el servicio tiene senal configurada, exigir su pago para confirmar el hueco ofrecido.">
          <Toggle on={config.listaEsperaOfertaPideSenal} onChange={v => setC('listaEsperaOfertaPideSenal', v)} disabled={!config.listaEsperaMatchingActivo} />
        </FieldRow>
        <FieldRow label="Avisar si el hueco caduca" hint="Mensaje al candidato cuando el hueco que se le ofrecio lo reserva otra persona.">
          <Toggle on={config.listaEsperaAvisarCaducado} onChange={v => setC('listaEsperaAvisarCaducado', v)} disabled={!config.listaEsperaMatchingActivo} />
        </FieldRow>
      </Section>

      <Section title="Canal de envio" desc="Hoy los avisos se mandan por WhatsApp. Las plantillas estan aprobadas por Meta: el texto es fijo y solo se rellenan los datos de cada cita (nombre, servicio, hora...).">
        <FieldRow label="Canal" hint="SMS / email de respaldo: proximamente.">
          <Badge tone="primary">WhatsApp</Badge>
        </FieldRow>
      </Section>
    </>
  );
}

function PasarelaStripeSection({ negocioId }: { negocioId: string }) {
  const [accountId, setAccountId] = useState('');
  const [configurado, setConfigurado] = useState(false);
  const [pk, setPk] = useState('');
  const [sk, setSk] = useState('');
  const [whsec, setWhsec] = useState('');
  const [saving, setSaving] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [desconectando, setDesconectando] = useState(false);
  const [retorno, setRetorno] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!negocioId) return;
    supabase.from('negocio_pasarela').select('configurado, publishable_key, stripe_account_id').eq('negocio_id', negocioId).maybeSingle()
      .then(({ data }: any) => { if (data) { setConfigurado(!!data.configurado); setPk(data.publishable_key || ''); setAccountId(data.stripe_account_id || ''); } });
  }, [negocioId]);

  // Vuelta del OAuth de Stripe: ?stripe=conectado|error|denegado|expirado.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const p = new URLSearchParams(window.location.search).get('stripe');
    if (!p) return;
    const map: Record<string, string> = {
      conectado: 'Tu cuenta de Stripe ha quedado conectada. Los cobros iran a tu banco.',
      error: 'No se pudo completar la conexion con Stripe. Intentalo de nuevo.',
      denegado: 'Cancelaste la conexion con Stripe.',
      expirado: 'El enlace caduco. Vuelve a pulsar "Conectar con Stripe".',
    };
    setRetorno(map[p] || '');
    const url = new URL(window.location.href); url.searchParams.delete('stripe');
    window.history.replaceState({}, '', url.toString());
  }, []);

  const conectadoConnect = !!accountId;
  const conectadoLegacy = configurado && !accountId;
  const webhookUrl = `https://vtrggiogjrhqtwbhbgia.supabase.co/functions/v1/stripe-webhook?negocio=${negocioId}`;

  async function conectar() {
    setMsg(''); setConnecting(true);
    try {
      const { data, error } = await supabase.functions.invoke('stripe-connect-oauth', { body: { action: 'start' } });
      const res = (data ?? {}) as { url?: string; error?: string };
      if (error || !res.url) {
        setMsg(res.error === 'connect_no_configurado'
          ? 'La conexion con Stripe aun no esta habilitada en Mecha. Avisanos.'
          : 'No se pudo iniciar la conexion con Stripe.');
        setConnecting(false); return;
      }
      window.location.href = res.url;
    } catch { setMsg('Error al conectar con Stripe.'); setConnecting(false); }
  }

  async function desconectar() {
    if (typeof window !== 'undefined' && !window.confirm('¿Desconectar tu cuenta de Stripe? Los cobros volveran a la cuenta de Mecha hasta que la vuelvas a conectar.')) return;
    setMsg(''); setDesconectando(true);
    try {
      const { data, error } = await supabase.rpc('desconectar_stripe', { p_negocio_id: negocioId });
      const res = (data ?? {}) as { ok?: boolean };
      if (error || !res.ok) { setMsg('No se pudo desconectar.'); setDesconectando(false); return; }
      setAccountId(''); setConfigurado(false); setRetorno(''); setMsg('Cuenta desconectada.');
    } catch { setMsg('No se pudo desconectar.'); }
    setDesconectando(false);
  }

  async function guardar() {
    setMsg('');
    if (sk.trim().length < 10) { setMsg('Pega tu clave secreta (sk_...).'); return; }
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc('guardar_pasarela_stripe', {
        p_secret_key: sk.trim(), p_webhook_secret: whsec.trim() || null, p_publishable_key: pk.trim() || null,
      });
      const res = (data ?? {}) as { ok?: boolean; error?: string };
      if (error || !res.ok) { setMsg('No se pudo guardar. Revisa las claves.'); setSaving(false); return; }
      setConfigurado(true); setSk(''); setWhsec('');
      setMsg('Guardado. Tu cuenta Stripe queda conectada (modo clave propia).');
    } catch { setMsg('Error al guardar.'); }
    setSaving(false);
  }

  return (
    <Section title="Pasarela de pago (Stripe)"
      desc="Conecta TU cuenta Stripe para que los cobros online (senal, QR, retenciones) vayan a tu banco. Nunca vemos tu clave secreta: te llevamos a Stripe y solo guardamos el identificador de tu cuenta. Si no la conectas, se usa la cuenta de Mecha por defecto.">
      {!!retorno && (
        <div style={{ fontSize: 12.5, color: '#0f9d6b', background: 'rgba(15,157,107,0.10)', border: '1px solid rgba(15,157,107,0.3)', borderRadius: 10, padding: '9px 12px', marginBottom: 12 }}>{retorno}</div>
      )}
      <FieldRow label="Estado">
        <span style={{ fontSize: 13, fontWeight: 700, color: (conectadoConnect || conectadoLegacy) ? '#0f9d6b' : '#b45309' }}>
          {conectadoConnect ? 'Conectada con Stripe' : conectadoLegacy ? 'Conectada (clave propia)' : 'No conectada (usando cuenta Mecha)'}
        </span>
      </FieldRow>

      {conectadoConnect ? (
        <>
          <FieldRow label="Cuenta">
            <span style={{ fontSize: 12.5, color: '#5c5249', fontFamily: 'monospace' }}>{accountId}</span>
          </FieldRow>
          {!!msg && <div style={{ fontSize: 12.5, color: '#5c5249', marginTop: 4 }}>{msg}</div>}
          <div style={{ marginTop: 10 }}>
            <button onClick={desconectar} disabled={desconectando}
              style={{ padding: '10px 18px', background: '#fff', color: '#e23b34', border: '1px solid rgba(226,59,52,0.5)', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: desconectando ? 'default' : 'pointer', opacity: desconectando ? 0.7 : 1 }}>
              {desconectando ? 'Desconectando…' : 'Desconectar'}
            </button>
          </div>
        </>
      ) : (
        <>
          <p style={{ fontSize: 12.5, color: '#5c5249', margin: '4px 0 0' }}>
            Pulsa el boton y te llevamos a Stripe para conectar (o crear) tu cuenta. Al volver, tus cobros iran a tu banco.
          </p>
          {!!msg && <div style={{ fontSize: 12.5, color: '#5c5249', marginTop: 4 }}>{msg}</div>}
          <div style={{ marginTop: 10 }}>
            <button onClick={conectar} disabled={connecting}
              onMouseEnter={(e) => { if (!connecting) e.currentTarget.style.filter = 'brightness(1.06)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.filter = 'none'; }}
              style={{ padding: '10px 18px', background: '#635bff', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: connecting ? 'default' : 'pointer', opacity: connecting ? 0.7 : 1, boxShadow: '0 6px 16px rgba(99,91,255,0.28)', transition: 'filter 0.16s ease' }}>
              {connecting ? 'Abriendo Stripe…' : 'Conectar con Stripe'}
            </button>
          </div>

          <details style={{ marginTop: 16 }}>
            <summary style={{ fontSize: 12, color: '#8a7d70', cursor: 'pointer' }}>Opcion avanzada: conectar pegando tu clave secreta (no recomendado)</summary>
            <div style={{ marginTop: 10 }}>
              <FieldRow label="Clave secreta (sk_)" hint="Stripe -> Desarrolladores -> Claves de API -> Clave secreta.">
                <STextInput value={sk} onChange={setSk} type="password" placeholder={conectadoLegacy ? 'dejar vacio para no cambiar' : 'sk_live_...'} />
              </FieldRow>
              <FieldRow label="Signing secret del webhook (whsec_)" hint="Al crear el webhook en Stripe con la URL de abajo, Stripe te da este secreto.">
                <STextInput value={whsec} onChange={setWhsec} type="password" placeholder={conectadoLegacy ? 'dejar vacio para no cambiar' : 'whsec_...'} />
              </FieldRow>
              <FieldRow label="Clave publicable (pk_)" hint="Opcional, no es secreta.">
                <STextInput value={pk} onChange={setPk} placeholder="pk_live_..." />
              </FieldRow>
              <FieldRow label="URL del webhook" hint="Crea un webhook en Stripe con ESTA URL exacta y suscribe los eventos de pago (checkout, payment_intent, charge.refunded).">
                <span style={{ fontSize: 11.5, color: '#5c5249', wordBreak: 'break-all', fontFamily: 'monospace' }}>{webhookUrl}</span>
              </FieldRow>
              <div style={{ marginTop: 10 }}>
                <button onClick={guardar} disabled={saving}
                  style={{ padding: '9px 16px', background: '#fff', color: '#1c1814', border: '1px solid rgba(40,30,24,0.2)', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.7 : 1 }}>
                  {saving ? 'Guardando…' : 'Guardar clave'}
                </button>
              </div>
            </div>
          </details>
        </>
      )}
    </Section>
  );
}

function PasarelaRedsysSection({ negocioId }: { negocioId: string }) {
  const [activo, setActivo] = useState(false);
  const [fuc, setFuc] = useState('');
  const [terminal, setTerminal] = useState('1');
  const [key, setKey] = useState('');
  const [test, setTest] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!negocioId) return;
    supabase.from('negocio_pasarela').select('proveedor, redsys_fuc, redsys_terminal, redsys_test').eq('negocio_id', negocioId).maybeSingle()
      .then(({ data }: any) => { if (data) { setActivo(data.proveedor === 'redsys'); setFuc(data.redsys_fuc || ''); setTerminal(data.redsys_terminal || '1'); setTest(data.redsys_test !== false); } });
  }, [negocioId]);

  const notifUrl = `https://vtrggiogjrhqtwbhbgia.supabase.co/functions/v1/redsys-notificacion?negocio=${negocioId}`;

  async function guardar() {
    setMsg('');
    if (fuc.trim().length < 6 || key.trim().length < 10) { setMsg('Rellena el FUC y la clave secreta.'); return; }
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc('guardar_pasarela_redsys', {
        p_fuc: fuc.trim(), p_terminal: terminal.trim() || '1', p_secret_key: key.trim(), p_test: test,
      });
      const res = (data ?? {}) as { ok?: boolean };
      if (error || !res.ok) { setMsg('No se pudo guardar. Revisa los datos.'); setSaving(false); return; }
      setActivo(true); setKey('');
      setMsg('Guardado. Redsys queda como tu pasarela activa.');
    } catch { setMsg('Error al guardar.'); }
    setSaving(false);
  }

  return (
    <Section title="Pasarela de pago (Redsys / Bizum)"
      desc="Alternativa a Stripe: cobra por el TPV virtual de tu banco (Redsys), con Bizum incluido si tu banco lo tiene activo. La clave se guarda cifrada. Activar Redsys hace que tus cobros online vayan por tu banco en vez de Stripe.">
      <FieldRow label="Estado">
        <span style={{ fontSize: 13, fontWeight: 700, color: activo ? '#0f9d6b' : '#736658' }}>{activo ? 'Redsys activo' : 'No activo'}</span>
      </FieldRow>
      <FieldRow label="Codigo de comercio (FUC)" hint="Tu numero de comercio Redsys (lo da tu banco).">
        <STextInput value={fuc} onChange={setFuc} placeholder="999008881" />
      </FieldRow>
      <FieldRow label="Terminal" hint="Normalmente 1.">
        <STextInput value={terminal} onChange={setTerminal} placeholder="1" width={90} />
      </FieldRow>
      <FieldRow label="Clave secreta" hint="Clave SHA-256 de tu comercio Redsys.">
        <STextInput value={key} onChange={setKey} type="password" placeholder={activo ? 'dejar vacio para no cambiar' : 'clave del banco'} />
      </FieldRow>
      <FieldRow label="Modo prueba (sandbox)" hint="Activo = entorno de test de Redsys; desactivado = cobros reales.">
        <Toggle on={test} onChange={setTest} />
      </FieldRow>
      <FieldRow label="URL de notificacion" hint="En tu panel Redsys, ponla como URL de notificacion online.">
        <span style={{ fontSize: 11.5, color: '#5c5249', wordBreak: 'break-all', fontFamily: 'monospace' }}>{notifUrl}</span>
      </FieldRow>
      {!!msg && <div style={{ fontSize: 12.5, color: '#5c5249', marginTop: 4 }}>{msg}</div>}
      <div style={{ marginTop: 10 }}>
        <button onClick={guardar} disabled={saving}
          onMouseEnter={(e) => { if (!saving) e.currentTarget.style.filter = 'brightness(1.06)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.filter = 'none'; }}
          style={{ padding: '10px 18px', background: '#f4501e', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.7 : 1, boxShadow: '0 6px 16px rgba(244,80,30,0.28)', transition: 'filter 0.16s ease' }}>
          {saving ? 'Guardando…' : 'Guardar y activar Redsys'}
        </button>
      </div>
    </Section>
  );
}

function FiscalidadSection({ negocioId }: { negocioId: string }) {
  const [nif, setNif] = useState('');
  const [razon, setRazon] = useState('');
  const [domicilio, setDomicilio] = useState('');
  const [serie, setSerie] = useState('A');
  const [iva, setIva] = useState(21);
  const [territorio, setTerritorio] = useState('comun');
  const [modalidad, setModalidad] = useState('verifactu');
  const [aplica, setAplica] = useState(true);
  const [activo, setActivo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!negocioId) return;
    supabase.from('config_fiscal')
      .select('nif, razon_social, domicilio_fiscal, serie_defecto, tipo_iva_defecto, territorio, modalidad, aplica_verifactu, activo')
      .eq('negocio_id', negocioId).maybeSingle()
      .then(({ data }: any) => {
        if (!data) return;
        setNif(data.nif || ''); setRazon(data.razon_social || ''); setDomicilio(data.domicilio_fiscal || '');
        setSerie(data.serie_defecto || 'A'); setIva(Number(data.tipo_iva_defecto ?? 21));
        setTerritorio(data.territorio || 'comun'); setModalidad(data.modalidad || 'verifactu');
        setAplica(data.aplica_verifactu !== false); setActivo(data.activo === true);
      });
  }, [negocioId]);

  const foral = territorio !== 'comun';

  async function guardar() {
    setMsg('');
    if (nif.trim().length < 8) { setMsg('Introduce un NIF/CIF valido.'); return; }
    setSaving(true);
    try {
      const { error } = await supabase.rpc('upsert_config_fiscal', {
        p_negocio_id: negocioId,
        p_nif: nif.trim(),
        p_razon_social: razon.trim() || null,
        p_domicilio_fiscal: domicilio.trim() || null,
        p_tipo_iva_defecto: iva,
        p_territorio: territorio,
        p_serie_defecto: serie.trim() || 'A',
        p_modalidad: modalidad,
        p_aplica_verifactu: foral ? false : aplica,
      });
      if (error) { setMsg('No se pudo guardar. Revisa los datos.'); setSaving(false); return; }
      setMsg('Datos fiscales guardados.');
    } catch { setMsg('Error al guardar.'); }
    setSaving(false);
  }

  return (
    <Section title="Fiscalidad (facturacion / VeriFactu)"
      desc="Identidad fiscal de tu salon para tickets y facturas. La emision legal a Hacienda (VeriFactu) se activa mas adelante, cuando este el certificado; aqui defines tus datos.">
      <FieldRow label="Estado de facturacion">
        <span style={{ fontSize: 13, fontWeight: 700, color: activo ? '#0f9d6b' : '#736658' }}>{activo ? 'Facturacion activa' : 'No activa (solo configuracion)'}</span>
      </FieldRow>
      <FieldRow label="NIF / CIF" hint="Identificador fiscal del salon (obligado tributario).">
        <STextInput value={nif} onChange={setNif} placeholder="B12345678" />
      </FieldRow>
      <FieldRow label="Razon social" hint="Nombre fiscal de la empresa o autonomo.">
        <STextInput value={razon} onChange={setRazon} placeholder="Peluqueria Ejemplo S.L." />
      </FieldRow>
      <FieldRow label="Domicilio fiscal">
        <STextInput value={domicilio} onChange={setDomicilio} placeholder="Calle, numero, CP, ciudad" />
      </FieldRow>
      <FieldRow label="Serie de factura" hint="Prefijo de la numeracion. Normalmente 'A'.">
        <STextInput value={serie} onChange={setSerie} placeholder="A" width={90} />
      </FieldRow>
      <FieldRow label="Tipo de IVA por defecto" hint="Peluqueria suele ser 21%. Confirmalo con tu asesor.">
        <NumberInput value={iva} onChange={(v) => setIva(Number(v) || 0)} unit="%" min={0} max={21} width={100} />
      </FieldRow>
      <FieldRow label="Territorio" hint="Pais Vasco y Navarra usan TicketBAI/Batuz, no VeriFactu.">
        <Segmented value={territorio} onChange={(v) => setTerritorio(v)} options={[
          { value: 'comun', label: 'Comun' },
          { value: 'foral_pv', label: 'Pais Vasco' },
          { value: 'foral_navarra', label: 'Navarra' },
        ]} />
      </FieldRow>
      <FieldRow label="Modalidad" hint="VeriFactu: se remite a Hacienda en tiempo real. No VeriFactu: se conserva firmado.">
        <Segmented disabled={foral} value={modalidad} onChange={(v) => setModalidad(v)} options={[
          { value: 'verifactu', label: 'VeriFactu' },
          { value: 'no_verifactu', label: 'No VeriFactu' },
        ]} />
      </FieldRow>
      <FieldRow label="Aplica VeriFactu" hint="Desactivalo si el salon esta en SII, modulos o territorio foral.">
        <Toggle on={foral ? false : aplica} onChange={setAplica} disabled={foral} />
      </FieldRow>
      {foral && <div style={{ fontSize: 12, color: '#e08a00', marginTop: 2 }}>Territorio foral: VeriFactu no aplica; se usara TicketBAI/Batuz (proximamente).</div>}
      {!!msg && <div style={{ fontSize: 12.5, color: '#5c5249', marginTop: 4 }}>{msg}</div>}
      <div style={{ marginTop: 10 }}>
        <button onClick={guardar} disabled={saving}
          onMouseEnter={(e) => { if (!saving) e.currentTarget.style.filter = 'brightness(1.06)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.filter = 'none'; }}
          style={{ padding: '10px 18px', background: '#f4501e', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.7 : 1, boxShadow: '0 6px 16px rgba(244,80,30,0.28)', transition: 'filter 0.16s ease' }}>
          {saving ? 'Guardando…' : 'Guardar datos fiscales'}
        </button>
      </div>
    </Section>
  );
}

// Pestana Pagos: pasarelas de cobro online (Stripe Connect, Redsys/Bizum) y fiscalidad.
// Antes vivian escondidas dentro de "Politicas" y no se encontraban.
function TabPagos({ negocioId }: { negocioId: string }) {
  return (
    <>
      <PasarelaStripeSection negocioId={negocioId} />
      <PasarelaRedsysSection negocioId={negocioId} />
      <FiscalidadSection negocioId={negocioId} />
    </>
  );
}

function TabPoliticas({ config, setC, negocioId }: { config: ConfigState; setC: (k: keyof ConfigState, v: any) => void; negocioId: string }) {
  const on = config.depositoDinamicoActivo;
  return (
    <>
      <Section title="Deposito segun riesgo del cliente"
        desc="Ajusta la senal de cada servicio segun el historial del cliente: los fiables pagan menos y los que fallan (no-shows) mas. VIP/fiable = sin senal, cliente normal = la senal del servicio, con no-shows = se multiplica, muchos no-shows = prepago total. Se aplica a las reservas online; puedes forzar el perfil de un cliente concreto desde su ficha.">
        <FieldRow label="Activar deposito dinamico" hint="Si esta desactivado, la senal es la fija de cada servicio para todo el mundo.">
          <Toggle on={on} onChange={v => setC('depositoDinamicoActivo', v)} />
        </FieldRow>
        <FieldRow label="Como se decide el tipo de cada cliente" hint="Automatico usa el historial (no-shows/citas); Manual solo lo que fijes en cada ficha; Ambos = automatico y puedes corregirlo por cliente.">
          <Segmented disabled={!on} value={config.depositoModoClasificacion} onChange={v => setC('depositoModoClasificacion', v)} options={[
            { value: 'auto', label: 'Automatico' },
            { value: 'manual', label: 'Manual' },
            { value: 'ambos', label: 'Ambos' },
          ]} />
        </FieldRow>
        <FieldRow label="Cliente fiable (exento) a partir de" hint="Citas completadas sin ningun no-show para dejar de pedirle senal. Solo en modo Automatico o Ambos.">
          <NumberInput disabled={!on || config.depositoModoClasificacion === 'manual'} value={config.depositoUmbralFiableCompletadas} onChange={v => setC('depositoUmbralFiableCompletadas', v)} unit="citas" min={1} max={20} width={150} />
        </FieldRow>
        <FieldRow label="Los clientes VIP no pagan senal" hint="Un cliente VIP (mas de 10 citas o mas de 500 EUR gastados) queda exento automaticamente, aunque tenga algun no-show. Solo en modo Automatico o Ambos.">
          <Toggle disabled={!on || config.depositoModoClasificacion === 'manual'} on={config.depositoVipExento} onChange={v => setC('depositoVipExento', v)} />
        </FieldRow>
        <FieldRow label="Multiplicador para clientes con no-shows" hint="La senal del servicio se multiplica por este factor (tope: precio del servicio).">
          <NumberInput disabled={!on} value={config.depositoFactorRiesgo} onChange={v => setC('depositoFactorRiesgo', v)} unit="x" min={1} max={5} width={130} />
        </FieldRow>
        <FieldRow label="Prepago total a partir de" hint="Numero de no-shows con el que se exige pagar el 100% por adelantado. Solo en modo Automatico o Ambos.">
          <NumberInput disabled={!on || config.depositoModoClasificacion === 'manual'} value={config.depositoUmbralAltoNoShows} onChange={v => setC('depositoUmbralAltoNoShows', v)} unit="no-shows" min={1} max={10} width={160} />
        </FieldRow>
        <FieldRow label="Pedir senal tambien en reservas del mostrador" hint="Si el staff reserva a un cliente de riesgo, se ofrece pedir la senal: la cita queda pendiente y se confirma al pagar (no se auto-cancela). Desactivado, las reservas del staff se confirman al momento como siempre.">
          <Toggle disabled={!on} on={config.depositoStaffExigir} onChange={v => setC('depositoStaffExigir', v)} />
        </FieldRow>
      </Section>

      <Section title="Fianza: cobrar o retener (hold)"
        desc="Con 'Retener', la senal no se cobra: se deja una retencion (autorizacion) en la tarjeta del cliente. Si asiste, se libera; si no se presenta, se captura como penalizacion. Menos friccion para el cliente, misma proteccion anti no-show. El importe es el que ya calcula el deposito segun riesgo.">
        <FieldRow label="Como se toma la senal" hint="Cobrar: se carga al momento (y se devuelve si procede). Retener: se autoriza sin cobrar y solo se captura si hay no-show.">
          <Segmented value={config.depositoModoFianza} onChange={v => setC('depositoModoFianza', v)} options={[
            { value: 'cobro', label: 'Cobrar' },
            { value: 'hold', label: 'Retener (hold)' },
          ]} />
        </FieldRow>
        <FieldRow label="Capturar la retencion automaticamente en no-show" hint="Al marcar una cita como no-show se captura la fianza retenida sin mas pasos. Desactivado, la retencion queda para que la captures tu manualmente. Las retenciones caducan a los ~7 dias.">
          <Toggle disabled={config.depositoModoFianza !== 'hold'} on={config.depositoNoShowCapturaAuto} onChange={v => setC('depositoNoShowCapturaAuto', v)} />
        </FieldRow>
      </Section>

      <Section title="Propinas"
        desc="Ofrece al cliente dejar propina al pagar por QR o enlace. Se suma al cobro y se atribuye al profesional que le atendio (aparece en Mi Jornada). Solo en el pago del total, no en la senal.">
        <FieldRow label="Ofrecer propina al pagar" hint="Si esta activo, la pagina de pago muestra botones de propina sugerida y una opcion de otra cantidad.">
          <Toggle on={config.propinasActivo} onChange={v => setC('propinasActivo', v)} />
        </FieldRow>
        <FieldRow label="Porcentajes sugeridos" hint="Los tres botones de propina que vera el cliente, calculados sobre el importe a pagar.">
          <div style={{ display: 'flex', gap: 8 }}>
            {[0, 1, 2].map((i) => (
              <NumberInput key={i} disabled={!config.propinasActivo}
                value={config.propinasSugeridas[i] ?? 0}
                onChange={(v) => { const arr = [...config.propinasSugeridas]; arr[i] = Number(v) || 0; setC('propinasSugeridas', arr); }}
                unit="%" min={0} max={100} width={90} />
            ))}
          </div>
        </FieldRow>
      </Section>

      <SoonBanner icon="shield" title="Politicas de cancelacion -- fase 4"
        desc="Penalizaciones por cancelacion tardia. Se activaran junto con el modulo de pagos." />
      <Section soon disabled title="Cancelacion de citas" desc="Reglas que se aplican cuando una cliente cancela su propia cita desde el portal o por mensaje.">
        <FieldRow label="Antelacion minima para cancelar sin penalizacion" hint="Si la cliente cancela con menos antelacion, se le aplica la penalizacion configurada abajo.">
          <NumberInput disabled value={24} onChange={() => {}} unit="h" max={168} />
        </FieldRow>
        <FieldRow label="Aplicar penalizacion por cancelacion tardia" hint="Si esta activo, se cobra un cargo cuando la cancelacion se hace fuera del plazo.">
          <Toggle disabled on={true} onChange={() => {}} />
        </FieldRow>
        <FieldRow label="Importe de la penalizacion" hint="Puede ser un porcentaje del servicio o un importe fijo.">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Segmented disabled value="pct" onChange={() => {}} options={[
              { value: 'pct', label: '% del servicio' },
              { value: 'eur', label: 'Importe fijo' },
            ]} />
            <NumberInput disabled value={50} onChange={() => {}} unit="%" max={100} />
          </div>
        </FieldRow>
      </Section>

      {/* Spec 13: Retención y caducidad RGPD (Art. 5.1.e) */}
      <Section
        title="Protección de datos y retención RGPD (Art. 5.1.e)"
        desc="Anonimización de clientes inactivos tras 3 años sin visitas ni cobros. Conserva la integridad contable y fiscal según VeriFactu/Ley Antifraude disociando los datos personales según el derecho al olvido."
      >
        <div style={{ padding: '4px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, color: T.textSec, lineHeight: 1.5 }}>
            El RGPD exige no conservar datos personales indefinidamente. La depuración sustituye nombres, teléfonos y correos de clientes sin actividad en más de 3 años por identificadores anónimos ('Cliente Anónimo RGPD').
          </div>
          <div style={{ marginTop: 6 }}>
            <button
              onClick={async () => {
                try {
                  // Primero CONTAR, que es el aviso previo que pide la spec 13: quien vive de
                  // su cartera tiene derecho a saber a cuantas fichas afecta antes de que sea
                  // irreversible. Preguntar "¿seguro?" sin decir el numero no es avisar.
                  const { data: previo, error: errPrevio } = await supabase.rpc('ejecutar_retencion_rgpd', {
                    p_solo_contar: true,
                  });
                  if (errPrevio) throw errPrevio;
                  const prev = previo as any;
                  if (!prev?.ok) throw new Error(prev?.error ?? 'No se pudo consultar la retención.');

                  const candidatos = prev.candidatos ?? 0;
                  if (candidatos === 0) {
                    alert('No hay ninguna clienta que cumpla la política de retención. No se ha tocado nada.');
                    return;
                  }
                  const tanda = Math.min(candidatos, prev.por_tanda ?? 100);
                  if (!confirm(
                    `Se anonimizarán ${tanda} de ${candidatos} clientas sin actividad en más de 3 años.\n\n` +
                    'Se borran sus datos personales, su ficha de color y sus notas. Es IRREVERSIBLE ' +
                    'y no se puede deshacer.\n\n¿Continuar?'
                  )) return;

                  const { data, error } = await supabase.rpc('ejecutar_retencion_rgpd');
                  if (error) throw error;
                  const res = data as any;
                  if (!res?.ok) throw new Error(res?.error ?? 'No se pudo ejecutar la retención RGPD.');
                  const quedan = res.quedan ?? 0;
                  alert(
                    `Retención completada. Clientas anonimizadas: ${res.clientes_anonimizados ?? 0}.` +
                    (quedan > 0 ? `\n\nQuedan ${quedan}: vuelve a ejecutarlo para la siguiente tanda.` : '')
                  );
                } catch (err: any) {
                  alert(mensajeDeError(err, 'No se pudo ejecutar la retención RGPD.'));
                }
              }}
              style={{
                padding: '9px 16px',
                borderRadius: 9,
                background: 'rgba(79,70,229,0.10)',
                color: '#4338ca',
                border: '1px solid rgba(79,70,229,0.25)',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              🛡️ Ejecutar depuración y retención RGPD
            </button>
          </div>
        </div>
      </Section>
    </>
  );
}

// Normaliza un texto a slug de URL: minusculas, sin acentos, solo [a-z0-9-].
function slugifyPortal(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

// Foto del local para la ficha del directorio (tabla negocio_fotos, bucket
// publico salon-fotos). La primera por `orden` es la que sale en el listado.
type NegocioFoto = { id: string; url: string; alt: string | null; orden: number };

// Vista previa del directorio dentro de Ajustes.
//
// Embebe la pagina publica REAL (/salon.html?preview=1) en un iframe y le manda
// por postMessage lo que hay en el formulario ahora mismo, sin guardar. Se hace
// asi a proposito: la maqueta de la ficha y de la tarjeta vive en un unico sitio
// (web/assets), y una copia en React se desincronizaria del directorio en cuanto
// alguien tocara el CSS. La RPC no sirve para esto — exige directorio_visible, y
// aqui hay que poder verse antes de listarse.

// Lo que la RPC salon_directorio_publico no saca del formulario: hay que leerlo
// de las tablas del propio salon (autenticado, filtrando por negocio_id).
type BaseDirectorio = {
  valoracion: number | null;
  resenas_total: number;
  servicios: { nombre: string; precio: number; duracion: number; categoria: string | null }[];
  profesionales: { nombre: string }[];
  resenas: { puntuacion: number; comentario: string | null; autor: string | null; fecha: string }[];
  horario: { dia: number; abierto: boolean; apertura: string | null; cierre: string | null }[];
};

// Ancho logico del iframe: se pinta siempre a tamano escritorio y se escala para
// caber en el panel. Sin esto, en un panel estrecho saldria la maqueta movil y el
// salon creeria que asi es como se le ve.
const ANCHO_PREVIEW = 1080;

function VistaPreviaDirectorio({ negocioId, datosPortal, avisos }: {
  negocioId: string;
  datosPortal: {
    slug: string; nombre: string; descripcion: string; direccion: string;
    ciudad: string; provincia: string; telefono: string; web: string;
    fotos: { url: string; alt: string | null }[];
  };
  avisos: string[];
}) {
  const { isMobile } = useResponsive();
  const [abierto, setAbierto] = useState(!isMobile);
  const [vista, setVista] = useState<'ficha' | 'tarjeta'>('ficha');
  const [base, setBase] = useState<BaseDirectorio | null>(null);
  const [listo, setListo] = useState(false);
  const [sinIframe, setSinIframe] = useState(false);
  const [alto, setAlto] = useState(900);
  const [escala, setEscala] = useState(1);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const cajaRef = useRef<HTMLDivElement | null>(null);

  // Se carga al desplegar, no al entrar en Ajustes: son cuatro consultas que la
  // mayoria de las visitas a esta pestana no necesitan.
  useEffect(() => {
    if (!abierto || !negocioId || base) return;
    let cancel = false;
    (async () => {
      const [srv, cats, profs, res, hor] = await Promise.all([
        supabase.from('servicios')
          .select('nombre, precio, duracion_activa_min, duracion_espera_min, duracion_activa_extra_min, categoria, categoria_id')
          .eq('negocio_id', negocioId).eq('activo', true).eq('reservable_online', true),
        supabase.from('categorias_servicio').select('id, nombre, orden').eq('negocio_id', negocioId),
        supabase.from('profesionales').select('nombre').eq('negocio_id', negocioId).eq('activo', true).order('nombre'),
        supabase.from('resenas').select('puntuacion, comentario, autor_nombre, created_at')
          .eq('negocio_id', negocioId).eq('visible', true).order('created_at', { ascending: false }),
        supabase.from('negocio_horarios').select('dia_semana, abierto, apertura, cierre')
          .eq('negocio_id', negocioId).order('dia_semana'),
      ]);
      if (cancel) return;

      const catsPorId = new Map((cats.data || []).map((c) => [c.id as string, c as { nombre: string; orden: number | null }]));
      const servicios = ((srv.data || []) as Record<string, unknown>[]).map((s) => {
        const cat = s.categoria_id ? catsPorId.get(s.categoria_id as string) : undefined;
        return {
          nombre: String(s.nombre || ''),
          precio: Number(s.precio) || 0,
          duracion: (Number(s.duracion_activa_min) || 0) + (Number(s.duracion_espera_min) || 0) + (Number(s.duracion_activa_extra_min) || 0),
          categoria: (cat?.nombre ?? (s.categoria as string | null)) || null,
          orden: cat?.orden ?? null,
        };
      });
      // Mismo orden que la RPC: por orden de categoria (las sueltas al final) y luego por nombre.
      servicios.sort((a, b) => {
        const oa = a.orden ?? Number.MAX_SAFE_INTEGER;
        const ob = b.orden ?? Number.MAX_SAFE_INTEGER;
        return oa !== ob ? oa - ob : a.nombre.localeCompare(b.nombre, 'es');
      });

      const puntuaciones = (res.data || []).map((r) => Number(r.puntuacion) || 0);
      setBase({
        valoracion: puntuaciones.length
          ? Math.round((puntuaciones.reduce((a, b) => a + b, 0) / puntuaciones.length) * 10) / 10
          : null,
        resenas_total: puntuaciones.length,
        servicios: servicios.map(({ orden: _orden, ...s }) => s),
        profesionales: (profs.data || []).map((p) => ({ nombre: String(p.nombre || '') })),
        resenas: (res.data || []).slice(0, 10).map((r) => ({
          puntuacion: Number(r.puntuacion) || 0,
          comentario: r.comentario as string | null,
          autor: r.autor_nombre as string | null,
          fecha: r.created_at as string,
        })),
        horario: (hor.data || []).map((h) => ({
          dia: Number(h.dia_semana) || 0,
          abierto: !!h.abierto,
          apertura: h.apertura as string | null,
          cierre: h.cierre as string | null,
        })),
      });
    })();
    return () => { cancel = true; };
  }, [abierto, negocioId, base]);

  // Mismos nombres de campo que devuelve salon_directorio_publico: la pagina de
  // vista previa pinta con el mismo codigo que la ficha publica.
  const payload = useMemo(() => ({
    slug: datosPortal.slug,
    nombre: datosPortal.nombre,
    descripcion: datosPortal.descripcion || null,
    direccion: datosPortal.direccion || null,
    ciudad: datosPortal.ciudad || null,
    provincia: datosPortal.provincia || null,
    telefono: datosPortal.telefono || null,
    web: datosPortal.web || null,
    fotos: datosPortal.fotos,
    valoracion: base?.valoracion ?? null,
    resenas_total: base?.resenas_total ?? 0,
    servicios: base?.servicios ?? [],
    profesionales: base?.profesionales ?? [],
    resenas: base?.resenas ?? [],
    horario: base?.horario ?? [],
  }), [datosPortal, base]);

  useEffect(() => {
    if (!abierto) return;
    const onMsg = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if (!iframeRef.current || ev.source !== iframeRef.current.contentWindow) return;
      const m = ev.data as { tipo?: string; alto?: number };
      if (m?.tipo === 'mecha-preview-listo') setListo(true);
      if (m?.tipo === 'mecha-preview-alto' && m.alto) setAlto(Math.max(240, m.alto));
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [abierto]);

  // La pagina publica solo existe donde se sirve web/ (produccion o
  // scripts/serve-web.mjs). En el dev server de Expo no esta, y sin este aviso
  // el panel se quedaria en blanco sin explicar por que.
  useEffect(() => {
    if (!abierto || listo) return;
    const t = setTimeout(() => setSinIframe(true), 4000);
    return () => clearTimeout(t);
  }, [abierto, listo]);

  useEffect(() => {
    if (!listo || !base) return;
    iframeRef.current?.contentWindow?.postMessage(
      { tipo: 'mecha-preview', vista, datos: payload },
      window.location.origin,
    );
  }, [listo, base, vista, payload]);

  useEffect(() => {
    const caja = cajaRef.current;
    if (!caja || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setEscala(Math.min(1, (caja.clientWidth || ANCHO_PREVIEW) / ANCHO_PREVIEW));
    });
    ro.observe(caja);
    return () => ro.disconnect();
  }, [abierto]);

  const avisosTodos = useMemo(() => {
    const lista = [...avisos];
    if (base && !base.servicios.length) {
      lista.push('No tienes servicios reservables online, asi que tu ficha sale sin precios: es lo primero que mira quien busca salon.');
    }
    return lista;
  }, [avisos, base]);

  return (
    <Section
      title="Vista previa"
      desc="Como ve tu salon una clienta que te encuentra en el directorio. Se actualiza con lo que escribes, antes de guardar."
      action={<Btn variant="ghost" onClick={() => setAbierto((v) => !v)}>{abierto ? 'Ocultar' : 'Ver'}</Btn>}
    >
      {abierto && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '6px 0 16px' }}>
          <Segmented
            value={vista}
            onChange={(v) => setVista(v as 'ficha' | 'tarjeta')}
            options={[
              { value: 'ficha', label: 'Su ficha' },
              { value: 'tarjeta', label: 'En resultados' },
            ]}
          />

          {avisosTodos.length > 0 && (
            <div style={{
              display: 'flex', flexDirection: 'column', gap: 6, padding: '11px 13px',
              background: 'rgba(224,138,0,0.10)', border: '1px solid rgba(224,138,0,0.28)', borderRadius: 10,
            }}>
              {avisosTodos.map((a) => (
                <span key={a} style={{ fontSize: 12, color: T.textSecondary, lineHeight: 1.5 }}>{a}</span>
              ))}
            </div>
          )}

          <div
            ref={cajaRef}
            style={{
              position: 'relative', width: '100%', overflow: 'hidden',
              border: `1px solid ${T.border}`, borderRadius: 12, background: '#f6f1ea',
              height: sinIframe && !listo ? 120 : alto * escala,
            }}
          >
            {sinIframe && !listo && (
              <div style={{ padding: 18, fontSize: 12.5, color: T.textSecondary, lineHeight: 1.6 }}>
                No se ha podido cargar la vista previa. Necesita el sitio publico, que en local
                sirve <code>node scripts/serve-web.mjs</code> (http://localhost:8080).
              </div>
            )}
            <iframe
              ref={iframeRef}
              src="/salon.html?preview=1"
              title="Vista previa del directorio"
              style={{
                width: ANCHO_PREVIEW, height: alto, border: 0, display: sinIframe && !listo ? 'none' : 'block',
                transform: `scale(${escala})`, transformOrigin: 'top left',
              }}
            />
          </div>
        </div>
      )}
    </Section>
  );
}

// Gestion del portal de reserva publica de ESTE salon (tabla negocio_portal).
// Cada negocio activa su portal, elige su enlace (slug) y que se muestra.
function TabReservaOnline({ negocioId, defaultNombre, defaultDireccion, defaultTelefono }: {
  negocioId: string;
  defaultNombre?: string;
  defaultDireccion?: string;
  defaultTelefono?: string;
}) {
  const router = useRouter();
  const { isMobile } = useResponsive();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activo, setActivo] = useState(true);
  const [slug, setSlug] = useState('');
  const [savedSlug, setSavedSlug] = useState('');
  const [nombre, setNombre] = useState('');
  const [direccion, setDireccion] = useState('');
  const [telefono, setTelefono] = useState('');
  const [web, setWeb] = useState('');
  const [idioma, setIdioma] = useState('es');
  const [mostrarPrecios, setMostrarPrecios] = useState('catalogo');
  const [captchaActivo, setCaptchaActivo] = useState(true);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  const [analyticsMeasurementId, setAnalyticsMeasurementId] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Directorio publico (/salones). Presencia opt-in: nadie sale listado sin pedirlo.
  const [directorioVisible, setDirectorioVisible] = useState(false);
  const [descripcion, setDescripcion] = useState('');
  const [ciudad, setCiudad] = useState('');
  const [provincia, setProvincia] = useState('');
  const [codigoPostal, setCodigoPostal] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [linkResenaGoogle, setLinkResenaGoogle] = useState('');
  const [fondoPortalUrl, setFondoPortalUrl] = useState('');
  const [subiendoFondo, setSubiendoFondo] = useState(false);
  // Mensaje del fondo: antes solo habia hueco para errores, pero ahora la foto
  // se guarda sola y hay que poder decir "guardada" o "falta el enlace".
  const [fondoMsg, setFondoMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [fotos, setFotos] = useState<NegocioFoto[]>([]);
  const [subiendoFotos, setSubiendoFotos] = useState(false);
  const [fotosMsg, setFotosMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [geocodificando, setGeocodificando] = useState(false);
  const [geoMsg, setGeoMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!negocioId) return;
    let cancel = false;
    (async () => {
      setLoading(true);
      const { data } = await supabase.from('negocio_portal').select('*').eq('negocio_id', negocioId).maybeSingle();
      if (cancel) return;
      if (data) {
        setActivo(!!data.portal_activo);
        setSlug(data.slug || '');
        setSavedSlug(data.slug || '');
        setNombre(data.nombre_publico || defaultNombre || '');
        setDireccion(data.direccion || defaultDireccion || '');
        setTelefono(data.telefono || defaultTelefono || '');
        setWeb(data.web || '');
        setIdioma(data.idioma || 'es');
        setMostrarPrecios(data.mostrar_precios || 'catalogo');
        setCaptchaActivo(data.captcha_activo !== undefined ? data.captcha_activo : true);
        const analyticsCfg = data.analytics_config as { enabled?: boolean; measurementId?: string } | null;
        setAnalyticsEnabled(analyticsCfg?.enabled || false);
        setAnalyticsMeasurementId(analyticsCfg?.measurementId || '');
        setDirectorioVisible(!!data.directorio_visible);
        setDescripcion(data.descripcion || '');
        setCiudad(data.ciudad || '');
        setProvincia(data.provincia || '');
        setCodigoPostal(data.codigo_postal || '');
        setLat(data.lat != null ? String(data.lat) : '');
        setLng(data.lng != null ? String(data.lng) : '');
        setLinkResenaGoogle(data.link_resena_google || '');
        setFondoPortalUrl(data.fondo_portal_url || '');
      } else {
        setActivo(true);
        setSlug(slugifyPortal(defaultNombre || ''));
        setNombre(defaultNombre || '');
        setDireccion(defaultDireccion || '');
        setTelefono(defaultTelefono || '');
      }
      const { data: fotosData } = await supabase
        .from('negocio_fotos')
        .select('id, url, alt, orden')
        .eq('negocio_id', negocioId)
        .order('orden')
        .order('created_at');
      if (cancel) return;
      setFotos((fotosData as NegocioFoto[]) || []);
      setLoading(false);
    })();
    return () => { cancel = true; };
  }, [negocioId]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  // En produccion la SPA se sirve bajo /app (app.json experiments.baseUrl); en dev, en raiz.
  const appBase = typeof window !== 'undefined' && window.location.pathname.startsWith('/app') ? '/app' : '';
  const enlace = savedSlug ? `${origin}${appBase}/r/${savedSlug}` : '';
  const qrSvg = useMemo(() => {
    if (!enlace) return '';
    try {
      const qr = qrcode(0, 'M');
      qr.addData(enlace);
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch {
      return '';
    }
  }, [enlace]);

  // Descarga un QR (SVG) como archivo, para imprimirlo o mandarlo a la imprenta.
  const descargarQR = useCallback((svg: string, nombreArchivo: string) => {
    if (!svg || typeof document === 'undefined') return;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, []);

  const enlaceResena = savedSlug ? `${origin}${appBase}/resena/${savedSlug}` : '';
  const qrResenaSvg = useMemo(() => {
    if (!enlaceResena) return '';
    try {
      const qr = qrcode(0, 'M');
      qr.addData(enlaceResena);
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch {
      return '';
    }
  }, [enlaceResena]);

  // QR a la ficha de Google del salon (enlace externo, lo pega el propio salon).
  const qrGoogleSvg = useMemo(() => {
    const link = linkResenaGoogle.trim();
    if (!link) return '';
    try {
      const qr = qrcode(0, 'M');
      qr.addData(link);
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch {
      return '';
    }
  }, [linkResenaGoogle]);

  // Coordenada opcional: vacio -> null. Devuelve undefined si el texto no es un
  // numero valido dentro de rango (la tabla tiene checks y rechazaria el upsert).
  const parseCoord = (raw: string, limite: number): number | null | undefined => {
    const t = raw.trim().replace(',', '.');
    if (!t) return null;
    const n = Number(t);
    if (!Number.isFinite(n) || n < -limite || n > limite) return undefined;
    return n;
  };

  // Rellena lat/lng a partir de la direccion escrita, via la edge
  // geocodificar-direccion (Nominatim en el servidor). Asi el salon no tiene
  // que buscar las coordenadas a mano en Google Maps.
  const geocodificar = useCallback(async () => {
    setGeoMsg(null);
    if (direccion.trim().length < 3 && ciudad.trim().length < 3) {
      setGeoMsg({ ok: false, text: 'Escribe al menos la calle (arriba) y la ciudad para poder localizarte.' });
      return;
    }
    setGeocodificando(true);
    try {
      const { data, error } = await supabase.functions.invoke('geocodificar-direccion', {
        body: { direccion: direccion.trim(), codigo_postal: codigoPostal.trim(), ciudad: ciudad.trim(), provincia: provincia.trim() },
      });
      if (error) {
        let code = '';
        try { code = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? ''; } catch { /* sin cuerpo */ }
        setGeoMsg({
          ok: false,
          text: code === 'no_encontrada' || code === 'direccion_insuficiente'
            ? 'No encontramos esa direccion. Revisa la calle y la ciudad, o pon las coordenadas a mano.'
            : 'No se pudo calcular ahora mismo. Intentalo de nuevo en un momento.',
        });
        return;
      }
      const d = data as { lat?: number; lng?: number } | null;
      if (d && Number.isFinite(d.lat) && Number.isFinite(d.lng)) {
        setLat(String(d.lat));
        setLng(String(d.lng));
        setGeoMsg({ ok: true, text: 'Coordenadas rellenadas. Comprueba el mapa en la vista previa y guarda.' });
      } else {
        setGeoMsg({ ok: false, text: 'No encontramos esa direccion. Revisa la calle y la ciudad, o pon las coordenadas a mano.' });
      }
    } catch {
      setGeoMsg({ ok: false, text: 'No se pudo calcular ahora mismo. Intentalo de nuevo en un momento.' });
    } finally {
      setGeocodificando(false);
    }
  }, [direccion, codigoPostal, ciudad, provincia]);

  const guardar = useCallback(async () => {
    setMsg(null);
    const s = slugifyPortal(slug);
    if (s.length < 3) { setMsg({ ok: false, text: 'El enlace debe tener al menos 3 caracteres (letras, numeros o guiones).' }); return; }
    const latNum = parseCoord(lat, 90);
    const lngNum = parseCoord(lng, 180);
    if (latNum === undefined) { setMsg({ ok: false, text: 'La latitud debe ser un numero entre -90 y 90.' }); return; }
    if (lngNum === undefined) { setMsg({ ok: false, text: 'La longitud debe ser un numero entre -180 y 180.' }); return; }
    setSaving(true);
    const { error } = await supabase.from('negocio_portal').upsert({
      negocio_id: negocioId,
      slug: s,
      nombre_publico: nombre.trim() || null,
      direccion: direccion.trim() || null,
      telefono: telefono.trim() || null,
      web: web.trim() || null,
      idioma,
      portal_activo: activo,
      mostrar_precios: mostrarPrecios,
      captcha_activo: captchaActivo,
      analytics_config: { enabled: analyticsEnabled, measurementId: analyticsMeasurementId.trim(), consentGiven: false },
      directorio_visible: directorioVisible,
      descripcion: descripcion.trim() || null,
      ciudad: ciudad.trim() || null,
      provincia: provincia.trim() || null,
      codigo_postal: codigoPostal.trim() || null,
      lat: latNum,
      lng: lngNum,
      link_resena_google: linkResenaGoogle.trim() || null,
      fondo_portal_url: fondoPortalUrl.trim() || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'negocio_id' });
    setSaving(false);
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '23505' || /duplicate|unique/i.test(error.message)) {
        setMsg({ ok: false, text: 'Ese enlace ya lo usa otro salon. Elige otro distinto.' });
      } else {
        setMsg({ ok: false, text: mensajeDeError(error, 'No se pudo guardar el portal.') });
      }
      return;
    }
    setSlug(s);
    setSavedSlug(s);
    setMsg({ ok: true, text: 'Portal guardado correctamente.' });
  }, [negocioId, slug, nombre, direccion, telefono, web, idioma, activo, mostrarPrecios, captchaActivo,
      analyticsEnabled, analyticsMeasurementId, directorioVisible, descripcion, ciudad, provincia, codigoPostal, lat, lng,
      linkResenaGoogle, fondoPortalUrl]);

  // Lo que penaliza en el directorio y el salon no tiene por que saber. Van con
  // la vista previa, al lado de lo que se esta viendo, no como error de guardado.
  const avisosDirectorio = useMemo(() => {
    const lista: string[] = [];
    if (!directorioVisible) lista.push('Ahora mismo no estas listado: esto es solo una vista previa, ninguna clienta ve tu ficha todavia.');
    if (!ciudad.trim()) lista.push('Sin ciudad no te encuentran buscando por zona: solo apareces buscando por nombre o por servicio.');
    if (!fotos.length) lista.push('Sin fotos sales con la inicial de tu nombre sobre un fondo de color, en la ficha y en el listado.');
    if (!descripcion.trim()) lista.push('Sin descripcion tu ficha no cuenta nada de tu salon.');
    if (!lat.trim() || !lng.trim()) lista.push('Sin coordenadas no te ordenamos por cercania cuando la clienta busca cerca de ella.');
    return lista;
  }, [directorioVisible, ciudad, fotos.length, descripcion, lat, lng]);

  // Las fotos NO esperan al boton "Guardar portal": se suben y se borran al
  // momento, porque cada una es una fila y un objeto en el bucket.
  const subirFotos = useCallback(async (files: FileList | null) => {
    if (!files || !files.length || !negocioId) return;
    setFotosMsg(null);
    setSubiendoFotos(true);
    const nuevas: NegocioFoto[] = [];
    let base = fotos.length ? Math.max(...fotos.map((f) => f.orden)) + 1 : 0;
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) { setFotosMsg({ ok: false, text: 'Solo se pueden subir imagenes.' }); continue; }
        if (file.size > 5 * 1024 * 1024) { setFotosMsg({ ok: false, text: `"${file.name}" supera los 5MB.` }); continue; }
        const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const c: any = (globalThis as any).crypto;
        const rand = c && typeof c.randomUUID === 'function' ? c.randomUUID() : `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
        // La politica del bucket exige que la primera carpeta sea el negocio_id.
        const path = `${negocioId}/${rand}.${ext}`;
        const up = await supabase.storage.from('salon-fotos').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false });
        if (up.error) { setFotosMsg({ ok: false, text: 'No se pudo subir la foto.' }); continue; }
        const { data: pub } = supabase.storage.from('salon-fotos').getPublicUrl(path);
        const ins = await supabase.from('negocio_fotos')
          .insert({ negocio_id: negocioId, url: pub.publicUrl, orden: base })
          .select('id, url, alt, orden')
          .single();
        if (ins.error || !ins.data) {
          // Si la fila no entra, el objeto subido se queda huerfano: se retira.
          await supabase.storage.from('salon-fotos').remove([path]);
          setFotosMsg({ ok: false, text: mensajeDeError(ins.error, 'No se pudo guardar la foto.') });
          continue;
        }
        nuevas.push(ins.data as NegocioFoto);
        base += 1;
      }
      if (nuevas.length) {
        setFotos((prev) => [...prev, ...nuevas]);
        setFotosMsg({ ok: true, text: nuevas.length === 1 ? 'Foto subida.' : `${nuevas.length} fotos subidas.` });
      }
    } finally {
      setSubiendoFotos(false);
    }
  }, [negocioId, fotos]);

  // Retira del bucket un fondo que ya no se usa, para no ir dejando imagenes
  // huerfanas cada vez que se cambia. Solo toca objetos del propio negocio.
  const limpiarFondoDelBucket = async (url: string) => {
    const marca = '/salon-fotos/';
    const i = url.indexOf(marca);
    if (i < 0) return;
    const path = url.slice(i + marca.length).split('?')[0];
    if (!path.startsWith(`${negocioId}/fondo/`)) return;
    await supabase.storage.from('salon-fotos').remove([path]);
  };

  // La foto de fondo se guarda SOLA, igual que las de la galeria.
  //
  // Antes esto solo hacia `setFondoPortalUrl(...)`: la vista previa mostraba el
  // fondo nuevo, pero no se persistia nada. Si no pulsabas ademas "Guardar
  // portal", al volver a entrar la foto habia desaparecido — y la pantalla
  // habia dado a entender que estaba puesta.
  const subirFondoPortal = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !negocioId) return;
    if (!file.type.startsWith('image/')) { setFondoMsg({ ok: false, text: 'Selecciona una imagen.' }); return; }
    if (file.size > 5 * 1024 * 1024) { setFondoMsg({ ok: false, text: 'La imagen excede 5MB. Usa una imagen más pequeña.' }); return; }
    setSubiendoFondo(true); setFondoMsg(null);
    const anterior = fondoPortalUrl;
    try {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const rand = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      // Usamos 'salon-fotos' (bucket existente con políticas RLS correctas).
      // Subcarpeta 'fondo/' para distinguirlo de las fotos de galería.
      const path = `${negocioId}/fondo/fondo-${rand}.${ext}`;
      const up = await supabase.storage.from('salon-fotos').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false });
      if (up.error) {
        setFondoMsg({ ok: false, text: `No se pudo subir la foto (${up.error.message || 'error desconocido'}). Comprueba que tienes permisos en el bucket.` });
        return;
      }
      const { data } = supabase.storage.from('salon-fotos').getPublicUrl(path);
      const urlNueva = data.publicUrl;

      // Se escribe con UPDATE, no con upsert: `slug` es obligatorio en
      // negocio_portal, asi que no se puede crear la fila con el fondo suelto.
      const { data: filas, error: errGuardar } = await supabase
        .from('negocio_portal')
        .update({ fondo_portal_url: urlNueva, updated_at: new Date().toISOString() })
        .eq('negocio_id', negocioId)
        .select('negocio_id');

      if (errGuardar) {
        // Si no se ha podido guardar, el objeto subido sobra: fuera.
        await supabase.storage.from('salon-fotos').remove([path]);
        setFondoMsg({ ok: false, text: mensajeDeError(errGuardar, 'No se pudo guardar la foto de fondo.') });
        return;
      }

      setFondoPortalUrl(urlNueva);

      if (!filas || filas.length === 0) {
        // El portal aun no existe como fila (nunca se guardo). No se miente:
        // se dice que falta el paso que crea el portal.
        setFondoMsg({ ok: false, text: 'Imagen subida, pero tu portal todavía no está creado. Pulsa «Guardar portal» para dejarla puesta.' });
        return;
      }
      if (anterior) await limpiarFondoDelBucket(anterior);
      setFondoMsg({ ok: true, text: 'Foto de fondo guardada.' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      setFondoMsg({ ok: false, text: `Error al subir la imagen: ${msg}` });
    } finally {
      setSubiendoFondo(false);
    }
  };

  // Quitar tambien persiste: antes solo vaciaba el estado local y la foto
  // seguia puesta en el portal publico.
  const quitarFondoPortal = async () => {
    if (!negocioId) return;
    const anterior = fondoPortalUrl;
    setFondoMsg(null);
    const { error } = await supabase
      .from('negocio_portal')
      .update({ fondo_portal_url: null, updated_at: new Date().toISOString() })
      .eq('negocio_id', negocioId);
    if (error) {
      setFondoMsg({ ok: false, text: mensajeDeError(error, 'No se pudo quitar la foto de fondo.') });
      return;
    }
    setFondoPortalUrl('');
    if (anterior) await limpiarFondoDelBucket(anterior);
    setFondoMsg({ ok: true, text: 'Foto de fondo quitada.' });
  };

  const borrarFoto = useCallback(async (foto: NegocioFoto) => {
    setFotosMsg(null);
    const { error } = await supabase.from('negocio_fotos').delete().eq('id', foto.id);
    if (error) { setFotosMsg({ ok: false, text: mensajeDeError(error, 'No se pudo borrar la foto.') }); return; }
    // El objeto del bucket se retira despues: si falla, la foto ya no se ve.
    const marca = '/salon-fotos/';
    const i = foto.url.indexOf(marca);
    if (i >= 0) await supabase.storage.from('salon-fotos').remove([foto.url.slice(i + marca.length)]);
    setFotos((prev) => prev.filter((f) => f.id !== foto.id));
  }, []);

  // La foto principal es la de `orden` mas bajo: es la unica que sale en el
  // listado del directorio, el resto solo en la ficha.
  const hacerPrincipal = useCallback(async (foto: NegocioFoto) => {
    setFotosMsg(null);
    const resto = fotos.filter((f) => f.id !== foto.id);
    const ordenadas = [foto, ...resto].map((f, i) => ({ ...f, orden: i }));
    setFotos(ordenadas);
    for (const f of ordenadas) {
      const { error } = await supabase.from('negocio_fotos').update({ orden: f.orden }).eq('id', f.id);
      if (error) { setFotosMsg({ ok: false, text: mensajeDeError(error, 'No se pudo reordenar.') }); return; }
    }
  }, [fotos]);

  if (loading) {
    return <div style={{ padding: 40, textAlign: 'center', color: T.textTertiary }}>Cargando portal...</div>;
  }

  return (
    <>
      <Section title="Portal publico" desc="Tu pagina para que las clientes reserven 24/7. Aqui activas el portal y eliges su enlace.">
        <FieldRow label="Portal activo" hint="Si esta apagado, el enlace muestra 'reservas no disponibles' y nadie puede reservar online.">
          <Toggle on={activo} onChange={setActivo} label={activo ? 'Activo' : 'Apagado'} />
        </FieldRow>
        {/* El recorrido enfoca AQUI en esta pestana: el paso dice "tu enlace y tu
            QR" y con la cabecera de la seccion no se veia ninguno de los dos. */}
        <FieldRow label="Enlace de reserva" hint="La direccion publica que compartes con tus clientes. Solo letras, numeros y guiones.">
          <div data-demo-config="reserva" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, color: T.textTertiary }}>{origin}{appBase}/r/</span>
              <STextInput value={slug} onChange={(v) => setSlug(slugifyPortal(v))} placeholder="mi-salon" width={200} />
            </div>
            {enlace && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: T.textSecondary, fontFamily: 'monospace' }}>{enlace}</span>
                <Btn variant="primary" size="sm" onClick={() => { if (typeof navigator !== 'undefined' && navigator.clipboard) { navigator.clipboard.writeText(enlace); setMsg({ ok: true, text: 'Enlace copiado.' }); } }}>Copiar</Btn>
                <Btn variant="ghost" size="sm" onClick={() => { if (typeof window !== 'undefined') window.open(enlace, '_blank'); }}>Abrir</Btn>
              </div>
            )}
            {!savedSlug && <span style={{ fontSize: 12, color: T.textTertiary }}>Guarda para activar el enlace.</span>}
            {qrSvg && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
                <div style={{ width: 104, height: 104, background: '#fff', border: `1px solid ${T.border}`, borderRadius: 10, padding: 6, flexShrink: 0 }} dangerouslySetInnerHTML={{ __html: qrSvg }} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 220 }}>
                  <span style={{ fontSize: 12, color: T.textTertiary }}>Imprime o comparte este codigo QR: lleva directo a tu pagina de reserva.</span>
                  <Btn variant="ghost" size="sm" onClick={() => descargarQR(qrSvg, `qr-reserva-${savedSlug}.svg`)}>Descargar QR</Btn>
                </div>
              </div>
            )}
          </div>
        </FieldRow>
        <FieldRow label="Foto de fondo" hint="Imagen principal del portal de reservas online. Usa una imagen horizontal (paisaje) de buena calidad (máx 5MB).">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 140, height: 78, borderRadius: 12, overflow: 'hidden', flexShrink: 0, background: T.bgCard, border: `1px solid ${T.border}`, display: 'grid', placeItems: 'center' }}>
              {fondoPortalUrl
                ? <img src={fondoPortalUrl} alt="Fondo portal" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : <span style={{ fontSize: 10, color: T.textTertiary }}>Sin foto</span>}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 13px', borderRadius: 8, background: 'rgba(244,80,30,0.14)', border: '1px solid rgba(244,80,30,0.4)', color: T.primaryHi, fontSize: 11, fontWeight: 600, cursor: subiendoFondo ? 'default' : 'pointer' }}>
                {subiendoFondo ? 'Subiendo...' : fondoPortalUrl ? 'Cambiar fondo' : 'Subir foto'}
                <input type="file" accept="image/*" disabled={subiendoFondo} onChange={e => subirFondoPortal(e.target.files)} style={{ display: 'none' }} />
              </label>
              {fondoPortalUrl && !subiendoFondo && (
                <button className="m-btn-danger" onClick={quitarFondoPortal} style={{ background: 'none', border: 'none', color: T.danger, fontSize: 11, fontWeight: 600, cursor: 'pointer', padding: 0, textAlign: 'left' }}>Quitar</button>
              )}
            </div>
          </div>
          {fondoMsg && (
            <div style={{ fontSize: 11, color: fondoMsg.ok ? T.success : T.danger, marginTop: 6 }}>{fondoMsg.text}</div>
          )}
        </FieldRow>
        <FieldRow label="Reseña de Google" hint="Pega el enlace para dejar una reseña en tu ficha de Google (Google Business). Generamos un QR para imprimir y dejar en el mostrador.">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <STextInput value={linkResenaGoogle} onChange={setLinkResenaGoogle} placeholder="https://g.page/r/..." width={isMobile ? undefined : 360} />
            {qrGoogleSvg && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, flexWrap: 'wrap' }}>
                <div style={{ width: 104, height: 104, background: '#fff', border: `1px solid ${T.border}`, borderRadius: 10, padding: 6, flexShrink: 0 }} dangerouslySetInnerHTML={{ __html: qrGoogleSvg }} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 220 }}>
                  <span style={{ fontSize: 12, color: T.textTertiary }}>Imprime este QR: lleva directo a dejar una reseña en Google.</span>
                  <Btn variant="ghost" size="sm" onClick={() => descargarQR(qrGoogleSvg, `qr-google-${savedSlug || 'salon'}.svg`)}>Descargar QR</Btn>
                </div>
              </div>
            )}
          </div>
        </FieldRow>
        <FieldRow label="Idioma del portal" hint="Idioma por defecto en el que se muestra a las clientes.">
          <SSelect width={180} value={idioma} onChange={setIdioma} options={[
            { value: 'es', label: 'Espanol' },
            { value: 'en', label: 'English' },
          ]} />
        </FieldRow>
      </Section>

      <Section title="Datos publicos" desc="Lo que ven las clientes en la cabecera del portal.">
        <FieldRow label="Nombre publico" hint="El nombre de tu salon tal y como aparece en el portal.">
          <STextInput value={nombre} onChange={setNombre} placeholder="Mi salon" width={isMobile ? undefined : 280} />
        </FieldRow>
        <FieldRow label="Direccion" hint="Direccion que se muestra bajo el nombre. Opcional.">
          <STextInput value={direccion} onChange={setDireccion} placeholder="Calle, numero, ciudad" width={isMobile ? undefined : 360} />
        </FieldRow>
        <FieldRow label="Telefono" hint="Telefono de contacto para las clientes. Opcional.">
          <div style={{ width: 240 }}><PhoneInput compact value={telefono} onChange={(e164) => setTelefono(e164)} placeholder="600 000 000" /></div>
        </FieldRow>
        <FieldRow label="Sitio web" hint="Tu web o redes. Se muestra en el portal para que las clientes te encuentren. Opcional.">
          <STextInput value={web} onChange={setWeb} placeholder="https://tusalon.com" width={isMobile ? undefined : 360} />
        </FieldRow>
      </Section>

      <Section title="Visibilidad" desc="Que informacion se ensena a la cliente.">
        <FieldRow label="Mostrar precios" hint="Mostrar el precio en el listado de servicios, solo al confirmar, o nunca.">
          <Segmented value={mostrarPrecios} onChange={setMostrarPrecios} options={[
            { value: 'catalogo', label: 'En el catalogo' },
            { value: 'tras_seleccion', label: 'Solo al confirmar' },
            { value: 'nunca', label: 'Nunca' },
          ]} />
        </FieldRow>
        <FieldRow label="Servicios visibles" hint="Cada servicio se expone o no desde Servicios (interruptor 'Reservable online').">
          <span style={{ fontSize: 13, color: T.textSecondary }}>Se gestiona por servicio en la pestana Servicios.</span>
        </FieldRow>
        <FieldRow label="Proteccion CAPTCHA" hint="Protege el portal contra bots automatizados. Recomendado: siempre activo.">
          <Toggle on={captchaActivo} onChange={setCaptchaActivo} label={captchaActivo ? 'Activo' : 'Inactivo'} />
        </FieldRow>
      </Section>

      <Section title="Directorio publico" desc="El buscador de salones de Mecha. Salir en el es opcional: solo aparece tu salon si lo pides aqui.">
        <FieldRow label="Aparecer en el directorio" hint="Si esta apagado no sales en el buscador. Tu enlace de reserva y tu QR siguen funcionando igual.">
          <Toggle on={directorioVisible} onChange={setDirectorioVisible} label={directorioVisible ? 'Listado' : 'No listado'} />
        </FieldRow>
        <FieldRow label="Descripcion" hint="Un par de frases sobre tu salon. Solo se ve en tu ficha del directorio, no en el portal de reserva.">
          <textarea
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            maxLength={600}
            placeholder="Barberia de barrio con veinte anos detras. Cortes clasicos y afeitado a navaja."
            style={{
              width: '100%', maxWidth: 520, minHeight: 76, padding: '8px 10px',
              background: T.bg, border: `1px solid ${T.border}`, borderRadius: 9,
              color: T.text, fontSize: 12.5, fontFamily: 'inherit', outline: 'none',
              resize: 'vertical', boxSizing: 'border-box', lineHeight: 1.5,
            }}
          />
        </FieldRow>
        <FieldRow label="Ciudad" hint="Es como te encuentran al buscar por zona. Sin ciudad solo apareces buscando por nombre o por servicio.">
          <STextInput value={ciudad} onChange={setCiudad} placeholder="A Coruna" width={isMobile ? undefined : 240} />
        </FieldRow>
        <FieldRow label="Provincia y codigo postal" hint="Opcionales. Ayudan a situar el salon en su ficha.">
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <STextInput value={provincia} onChange={setProvincia} placeholder="A Coruna" width={isMobile ? undefined : 200} />
            <STextInput value={codigoPostal} onChange={setCodigoPostal} placeholder="15004" width={isMobile ? undefined : 110} />
          </div>
        </FieldRow>
        <FieldRow label="Coordenadas" hint="Sirven para ordenar por cercania cuando la clienta busca cerca de ella. Pulsa el boton y las rellenamos desde tu direccion, o ponlas a mano (por ejemplo, copiadas de Google Maps).">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <STextInput value={lat} onChange={setLat} placeholder="Latitud: 43.3713" width={isMobile ? undefined : 180} />
              <STextInput value={lng} onChange={setLng} placeholder="Longitud: -8.4188" width={isMobile ? undefined : 180} />
            </div>
            <button
              onClick={geocodificar}
              disabled={geocodificando}
              style={{
                alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '7px 12px', borderRadius: 9, border: `1px solid ${T.border}`,
                background: T.bg, color: T.text, fontSize: 12.5, fontWeight: 600,
                cursor: geocodificando ? 'default' : 'pointer', opacity: geocodificando ? 0.6 : 1,
              }}
            >
              <SettingsIcon name="map" size={13} />
              {geocodificando ? 'Calculando…' : 'Calcular desde la direccion'}
            </button>
            {geoMsg && (
              <span style={{ fontSize: 12, color: geoMsg.ok ? '#1a7f37' : '#c0260a' }}>{geoMsg.text}</span>
            )}
          </div>
        </FieldRow>
        <FieldRow label="Fotos del local" hint="Se ven en tu ficha del directorio. La principal es ademas la que sale en el listado de resultados. JPG o PNG, max 5 MB cada una.">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {fotos.length > 0 && (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {fotos.map((f, i) => (
                  <div key={f.id} style={{ width: 132 }}>
                    <div style={{ position: 'relative', width: 132, height: 96, borderRadius: 9, overflow: 'hidden', background: T.bgCardHi, border: `1px solid ${T.border}` }}>
                      <img src={f.url} alt={f.alt || ''} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                      {i === 0 && (
                        <span style={{ position: 'absolute', top: 6, left: 6, padding: '2px 7px', borderRadius: 999, background: 'rgba(244,80,30,0.92)', color: '#fff', fontSize: 10, fontWeight: 700 }}>Principal</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 10, marginTop: 5 }}>
                      {i !== 0 && (
                        <button
                          onClick={() => hacerPrincipal(f)}
                          style={{ background: 'none', border: 'none', padding: 0, color: T.primaryHi, fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}
                        >Principal</button>
                      )}
                      <button
                        onClick={() => borrarFoto(f)}
                        style={{ background: 'none', border: 'none', padding: 0, color: T.danger, fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}
                      >Quitar</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 13px', borderRadius: 8, background: 'rgba(244,80,30,0.14)', border: '1px solid rgba(244,80,30,0.4)', color: T.primaryHi, fontSize: 11, fontWeight: 600, cursor: subiendoFotos ? 'default' : 'pointer' }}>
                {subiendoFotos ? 'Subiendo...' : fotos.length ? 'Anadir fotos' : 'Subir fotos'}
                <input type="file" accept="image/*" multiple disabled={subiendoFotos} onChange={(e) => { subirFotos(e.target.files); e.target.value = ''; }} style={{ display: 'none' }} />
              </label>
              {fotosMsg && <span style={{ fontSize: 11, color: fotosMsg.ok ? T.success : T.danger }}>{fotosMsg.text}</span>}
            </div>
            {!fotos.length && (
              <span style={{ fontSize: 11, color: T.textTertiary }}>Sin fotos, tu salon sale con la inicial de su nombre sobre un fondo de color.</span>
            )}
          </div>
        </FieldRow>
      </Section>

      <VistaPreviaDirectorio
        negocioId={negocioId}
        avisos={avisosDirectorio}
        datosPortal={{
          slug: savedSlug || slug,
          nombre,
          descripcion,
          direccion,
          ciudad,
          provincia,
          telefono,
          web,
          fotos: fotos.map((f) => ({ url: f.url, alt: f.alt })),
        }}
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 }}>
        <Btn variant="primary" onClick={guardar} disabled={saving}>{saving ? 'Guardando...' : 'Guardar portal'}</Btn>
        {msg && <span style={{ fontSize: 13, color: msg.ok ? T.success : T.danger }}>{msg.text}</span>}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// TabResenas: Gestión de opiniones del salón
// ---------------------------------------------------------------------------
function FlameIcon({ filled = true, size = 16, color = '#f4501e' }: { filled?: boolean; size?: number; color?: string }) {
  const path = 'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : 'none'} stroke={filled ? '#ff8a3d' : 'rgba(40,30,24,0.18)'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d={path} />
      </svg>
    </span>
  );
}

function FlamesRow({ value, size = 16, color }: { value: number; size?: number; color?: string }) {
  const count = Math.round(value);
  if (count <= 0) return null;
  return (
    <span style={{ display: 'inline-flex', gap: 2 }}>
      {Array.from({ length: count }).map((_, i) => (
        <FlameIcon key={i} filled={true} size={size} color={color} />
      ))}
    </span>
  );
}

// El indice `service_addons_salon_nombre_uk` impide dos add-ons de salon con el
// mismo nombre. El mensaje generico de 23505 ("Ya existe un registro con ...")
// no dice donde esta el otro, y el otro puede estar colgado de un servicio que
// no tienes delante: por eso este caso se traduce aparte.
function errorDeAddon(error: unknown): string {
  const texto = `${(error as { code?: string })?.code ?? ''} ${(error as { message?: string })?.message ?? ''}`;
  if (texto.includes('service_addons_salon_nombre_uk')) {
    return 'Ya hay un extra con ese nombre para todo el salon. Edita el que existe en vez de crear otro.';
  }
  return mensajeDeError(error);
}

// ===========================================================================
// EditServiceModal (preserved from original)
// ===========================================================================

function EditServiceModal({ service, onClose, onSave, onDelete, prof, override, onSaveOverride, onResetOverride, negocioId, categorias, onCreateCategoria }: {
  service: Servicio;
  onClose: () => void;
  onSave: (s: Servicio) => void;
  onDelete: (id: string) => void;
  prof?: { id: string; nombre: string; color: string } | null;
  override?: Override;
  onSaveOverride?: (serviceId: string, patch: Partial<Override>) => Promise<void>;
  onResetOverride?: (serviceId: string) => Promise<void>;
  negocioId?: string;
  categorias: CategoriaServicio[];
  onCreateCategoria: (input: { nombre: string; color: string }) => Promise<CategoriaServicio | null>;
}) {
  const isNew = !service.id;
  const isProfMode = !!prof;
  const catalogActiva = service.duracion_activa_min || 30;

  // Catalog mode state
  const [nombre, setNombre] = useState(service.nombre || '');
  const [precio, setPrecio] = useState<string | number>(service.precio ?? '');
  const [durActiva, setDurActiva] = useState(catalogActiva);
  const [categoriaId, setCategoriaId] = useState<string | null>(service.categoria_id ?? null);
  const [creandoCategoria, setCreandoCategoria] = useState(false);
  const [nuevaCategoriaNombre, setNuevaCategoriaNombre] = useState('');
  const [nuevaCategoriaColor, setNuevaCategoriaColor] = useState<CategoryColorToken>('primary');
  const [espera, setEspera] = useState(service.duracion_espera_min || 0);
  const [activaExtra, setActivaExtra] = useState(service.duracion_activa_extra_min || 0);
  const [minAntelacion, setMinAntelacion] = useState(service.min_antelacion_min || 0);
  const [reservableOnline, setReservableOnline] = useState(service.reservable_online ?? false);
  const [prepagoRequerido, setPrepagoRequerido] = useState(service.prepago_requerido ?? false);
  const [prepagoPorcentaje, setPrepagoPorcentaje] = useState<string>(service.prepago_porcentaje != null ? String(service.prepago_porcentaje) : '');
  const [prepagoCantidad, setPrepagoCantidad] = useState<string>(service.prepago_cantidad_fija != null ? String(service.prepago_cantidad_fija) : '');
  const [cancelacionHoras, setCancelacionHoras] = useState<string>(service.cancelacion_horas != null ? String(service.cancelacion_horas) : '');
  const [categoriaMinima, setCategoriaMinima] = useState(service.categoria_minima ?? '');
  const [fotoUrl, setFotoUrl] = useState<string | null>(service.foto_url ?? null);
  // Puesto fisico que hace falta para dar el servicio (lib/recursos.ts).
  const [recursoTipo, setRecursoTipo] = useState<TipoRecurso | ''>(service.recurso_tipo ?? '');
  const [recursoFase, setRecursoFase] = useState<FaseRecurso>(service.recurso_fase ?? 'final');
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const [fotoErr, setFotoErr] = useState('');

  // Add-ons state
  //
  // OJO con `duracion_min`: ya no se guarda desde aqui. Los add-ons son solo
  // dinero desde el 1 sep 2026 y la columna nace en 0 por defecto; el estado que
  // habia (siempre 0, sin ningun campo que lo escribiera) solo servia para que
  // el siguiente que lo leyera creyera que el formulario pide una duracion.
  const [addons, setAddons] = useState<Addon[]>([]);
  const [addonError, setAddonError] = useState('');
  const [newAddonNombre, setNewAddonNombre] = useState('');
  const [newAddonPrecio, setNewAddonPrecio] = useState('');
  // Ambito del add-on nuevo. 'salon' lo guarda con servicio_id null y con eso
  // aparece en los 78 servicios del catalogo de Jose sin crear 78 filas.
  const [newAddonAmbito, setNewAddonAmbito] = useState<'servicio' | 'salon'>('servicio');
  const [addingAddon, setAddingAddon] = useState(false);
  const [editingAddonId, setEditingAddonId] = useState<string | null>(null);
  const [editAddonNombre, setEditAddonNombre] = useState('');
  const [editAddonPrecio, setEditAddonPrecio] = useState('');

  // Category pricing state
  const [catPrices, setCatPrices] = useState<Record<string, string>>({});
  const [catPricesDb, setCatPricesDb] = useState<Record<string, number | null>>({});
  const [savingCatPrice, setSavingCatPrice] = useState<string | null>(null);

  // Cargador unico (lib/datos/addons.ts): trae los de ESTE servicio y ademas
  // los de salon (servicio_id null). Se usa la variante CRUDA, sin conciliar
  // nombres repetidos ni esconder los apagados: esta pantalla administra el
  // catalogo, y una fila que no se ve no se puede borrar.
  useEffect(() => {
    if (!service.id || isProfMode || !negocioId) return;
    let vigente = true;
    listarAddonsDeServicio(negocioId, service.id)
      .then(filas => { if (vigente) { setAddons(filas); setAddonError(''); } })
      .catch(e => { if (vigente) setAddonError(mensajeDeError(e)); });
    return () => { vigente = false; };
  }, [service.id, isProfMode, negocioId]);

  useEffect(() => {
    if (!service.id || isProfMode) return;
    supabase
      .from('service_category_pricing')
      .select('categoria, precio')
      .eq('servicio_id', service.id)
      .then(({ data }) => {
        const map: Record<string, string> = {};
        const db: Record<string, number | null> = {};
        (data ?? []).forEach((d: any) => {
          map[d.categoria] = String(d.precio);
          db[d.categoria] = d.precio;
        });
        setCatPrices(map);
        setCatPricesDb(db);
      });
  }, [service.id, isProfMode]);

  async function saveCatPrice(cat: string) {
    if (!service.id || !negocioId) return;
    setSavingCatPrice(cat);
    const raw = catPrices[cat]?.trim() ?? '';
    const val = parseFloat(raw);
    if (raw === '' || isNaN(val)) {
      await supabase.from('service_category_pricing')
        .delete()
        .eq('servicio_id', service.id)
        .eq('categoria', cat);
      setCatPricesDb(prev => { const n = { ...prev }; delete n[cat]; return n; });
      setCatPrices(prev => { const n = { ...prev }; delete n[cat]; return n; });
    } else {
      await supabase.from('service_category_pricing')
        .upsert({
          servicio_id: service.id,
          categoria: cat,
          precio: val,
          negocio_id: negocioId,
        }, { onConflict: 'servicio_id,categoria' });
      setCatPricesDb(prev => ({ ...prev, [cat]: val }));
    }
    setSavingCatPrice(null);
  }

  // Variants state
  const [variants, setVariants] = useState<any[]>([]);
  const [addingVariant, setAddingVariant] = useState(false);
  const [newVarNombre, setNewVarNombre] = useState('');
  const [newVarPrecio, setNewVarPrecio] = useState('');
  const [newVarDur, setNewVarDur] = useState(30);
  const [newVarEspera, setNewVarEspera] = useState(0);
  const [newVarExtra, setNewVarExtra] = useState(0);
  const [editingVarId, setEditingVarId] = useState<string | null>(null);
  const [editVarNombre, setEditVarNombre] = useState('');
  const [editVarPrecio, setEditVarPrecio] = useState('');
  const [editVarDur, setEditVarDur] = useState(30);
  const [editVarEspera, setEditVarEspera] = useState(0);
  const [editVarExtra, setEditVarExtra] = useState(0);

  useEffect(() => {
    if (!service.id || isProfMode) return;
    supabase
      .from('service_variants')
      .select('id, nombre, precio, duracion_activa_min, duracion_espera_min, duracion_activa_extra_min, activo')
      .eq('servicio_id', service.id)
      .order('nombre')
      .then(({ data }) => setVariants(data ?? []));
  }, [service.id, isProfMode]);

  // Prof mode state
  const [ovPrecio, setOvPrecio] = useState<string | number>(override?.precio ?? service.precio ?? '');
  const [ovDur, setOvDur] = useState<number>(override?.duracion ?? catalogActiva);
  const [ovEspera, setOvEspera] = useState<number>(override?.duracion_espera_min ?? service.duracion_espera_min ?? 0);
  const [ovExtra, setOvExtra] = useState<number>(override?.duracion_activa_extra_min ?? service.duracion_activa_extra_min ?? 0);
  const [ovActivo, setOvActivo] = useState<boolean>(override?.activo !== false);

  const [guardando, setGuardando] = useState(false);

  // Sube la foto del servicio al bucket publico servicio-fotos y guarda su URL.
  // Bucket publico (catalogo visible en el portal anonimo): se guarda la URL directa.
  const subirFoto = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !negocioId) return;
    if (!file.type.startsWith('image/')) { setFotoErr('Selecciona una imagen.'); return; }
    if (file.size > 5 * 1024 * 1024) { setFotoErr('La imagen excede 5MB. Por favor, usa una imagen más pequeña.'); return; }
    setSubiendoFoto(true); setFotoErr('');
    try {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const c: any = (globalThis as any).crypto;
      const rand = c && typeof c.randomUUID === 'function' ? c.randomUUID() : `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      const path = `${negocioId}/${rand}.${ext}`;
      const up = await supabase.storage.from('servicio-fotos').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false });
      if (up.error) { setFotoErr('No se pudo subir la foto.'); return; }
      const { data } = supabase.storage.from('servicio-fotos').getPublicUrl(path);
      setFotoUrl(data.publicUrl);
    } catch {
      setFotoErr('No se pudo subir la foto.');
    } finally {
      setSubiendoFoto(false);
    }
  };

  // Los inputs crudos heredan el color de su contenedor (una regla global fuerza
  // background:transparent en input/textarea; el color real lo da el marco que los envuelve).
  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '10px 12px', borderRadius: 8,
    background: 'transparent', border: `1px solid ${T.border}`,
    color: T.text, fontSize: 13, outline: 'none', fontFamily: 'inherit',
    boxSizing: 'border-box',
  };

  const accentColor = isProfMode ? prof!.color : T.primary;
  const accentSoft = isProfMode ? `${prof!.color}1a` : 'rgba(244,80,30,0.18)';
  const accentBorder = isProfMode ? `${prof!.color}55` : 'rgba(244,80,30,0.4)';
  const accentText = isProfMode ? prof!.color : T.primaryHi;

  const handleSave = async () => {
    setGuardando(true);
    if (isProfMode && service.id && onSaveOverride) {
      await onSaveOverride(service.id, {
        duracion: ovDur,
        duracion_espera_min: ovEspera,
        duracion_activa_extra_min: ovExtra,
        precio: parseFloat(String(ovPrecio)) || 0,
        activo: ovActivo,
      });
    } else {
      if (!nombre.trim()) { alert('El nombre del servicio es requerido'); setGuardando(false); return; }
      onSave({
        ...service, nombre, precio: parseFloat(String(precio)) || 0, duracion_activa_min: durActiva,
        categoria_id: categoriaId,
        duracion_espera_min: espera, duracion_activa_extra_min: activaExtra, min_antelacion_min: minAntelacion,
        reservable_online: reservableOnline, prepago_requerido: prepagoRequerido,
        prepago_porcentaje: prepagoPorcentaje.trim() ? parseFloat(prepagoPorcentaje) : null,
        prepago_cantidad_fija: prepagoCantidad.trim() ? parseFloat(prepagoCantidad) : null,
        cancelacion_horas: cancelacionHoras.trim() ? parseInt(cancelacionHoras) : null,
        categoria_minima: categoriaMinima || null,
        foto_url: fotoUrl,
        recurso_tipo: recursoTipo || null,
        recurso_fase: recursoFase,
      });
    }
    setGuardando(false);
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(11,18,32,0.65)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'grid', placeItems: 'center', zIndex: 100, padding: 24 }}>
      <div style={{ width: 520, maxWidth: '100%', maxHeight: '85vh', background: T.bgPanel, border: `1px solid ${T.borderHi}`, borderRadius: 18, boxShadow: '0 30px 80px rgba(0,0,0,0.6), 0 0 0 1px rgba(244,80,30,0.15)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 22px', paddingBottom: 0 }}>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: T.text }}>
            {isProfMode ? `Personalizar -- ${service.nombre}` : isNew ? 'Nuevo servicio' : 'Editar servicio'}
          </h3>
          <button
            onClick={onClose}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(148,163,184,0.15)'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = T.bgCard; }}
            style={{ width: 32, height: 32, borderRadius: 8, background: T.bgCard, border: `1px solid ${T.border}`, color: T.textSecondary, display: 'grid', placeItems: 'center', cursor: 'pointer', fontSize: 16, transition: 'all 0.15s ease' }}
          >x</button>
        </div>

        <div style={{ overflowY: 'auto', overflowX: 'hidden', flex: 1, padding: '18px 22px 4px' }}>
          {/* Banner prof */}
          {isProfMode && (
            <div style={{ background: `${prof!.color}14`, border: `1px solid ${prof!.color}33`, borderRadius: 10, padding: '11px 14px', marginBottom: 18, display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0, background: `linear-gradient(135deg, ${prof!.color}cc, ${prof!.color})`, display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700, color: '#fff' }}>
                {prof!.nombre.substring(0, 2).toUpperCase()}
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: T.text }}>{prof!.nombre}</div>
                <div style={{ fontSize: 11, color: T.textSecondary }}>Los cambios solo afectan a este profesional</div>
              </div>
            </div>
          )}

          {isProfMode ? (
            <div style={{ display: 'grid', gap: 14, paddingBottom: 4 }}>
              <FormField label="Precio (EUR)">
                <STextInput value={String(ovPrecio)} onChange={setOvPrecio} placeholder={String(service.precio)} />
                {service.precio != null && (
                  <div style={{ fontSize: 10, color: T.textTertiary, marginTop: 4 }}>Catalogo: {service.precio} EUR</div>
                )}
              </FormField>
              <FormField label="Tiempo activo (min)">
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[15, 30, 45, 60, 90].map(m => (
                    <button key={m} className={ovDur === m ? 'cfg-chip is-active' : 'cfg-chip'} onClick={() => setOvDur(m)}
                      style={{ flex: '1 1 calc(20% - 5px)', padding: '8px 6px', borderRadius: 8, background: ovDur === m ? accentSoft : 'rgba(148,163,184,0.06)', border: `1px solid ${ovDur === m ? accentBorder : T.border}`, color: ovDur === m ? accentText : T.textSecondary, fontSize: 11, fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s ease' }}>
                      {m}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 10, color: T.textTertiary, marginTop: 4 }}>Catalogo: {catalogActiva} min</div>
              </FormField>
              <FormField label="Tiempo de reposo (min)">
                <STextInput value={String(ovEspera)} onChange={v => setOvEspera(parseInt(v) || 0)} placeholder="0" type="number" />
                <div style={{ fontSize: 10, color: T.textTertiary, marginTop: 4 }}>Catalogo: {service.duracion_espera_min || 0} min</div>
              </FormField>
              <FormField label="Tiempo activo extra (min)">
                <STextInput value={String(ovExtra)} onChange={v => setOvExtra(parseInt(v) || 0)} placeholder="0" type="number" />
                <div style={{ fontSize: 10, color: T.textTertiary, marginTop: 4 }}>Catalogo: {service.duracion_activa_extra_min || 0} min</div>
              </FormField>
              <FormField label="Estado para este profesional">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Toggle on={ovActivo} onChange={() => setOvActivo(!ovActivo)} />
                  <span style={{ fontSize: 12, color: ovActivo ? T.success : T.textSecondary, fontWeight: 600 }}>
                    {ovActivo ? 'Activo' : 'No lo hace'}
                  </span>
                </div>
              </FormField>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 14, maxWidth: 480, paddingBottom: 4 }}>
              <FormField label="Nombre del servicio">
                <STextInput value={nombre} onChange={setNombre} placeholder="Ej. Corte + Barba" />
              </FormField>
              <FormField label="Foto del servicio (opcional)">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 62, height: 62, borderRadius: 12, overflow: 'hidden', flexShrink: 0, background: T.bgCard, border: `1px solid ${T.border}`, display: 'grid', placeItems: 'center' }}>
                    {fotoUrl
                      ? <img src={fotoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : <span style={{ fontSize: 10, color: T.textTertiary }}>Sin foto</span>}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 13px', borderRadius: 8, background: 'rgba(244,80,30,0.14)', border: '1px solid rgba(244,80,30,0.4)', color: T.primaryHi, fontSize: 11, fontWeight: 600, cursor: subiendoFoto ? 'default' : 'pointer' }}>
                      {subiendoFoto ? 'Subiendo...' : fotoUrl ? 'Cambiar foto' : 'Subir foto'}
                      <input type="file" accept="image/*" disabled={subiendoFoto} onChange={e => subirFoto(e.target.files)} style={{ display: 'none' }} />
                    </label>
                    {fotoUrl && !subiendoFoto && (
                      <button className="m-btn-danger" onClick={() => setFotoUrl(null)} style={{ background: 'none', border: 'none', color: T.danger, fontSize: 11, fontWeight: 600, cursor: 'pointer', padding: 0, textAlign: 'left' }}>Quitar</button>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 10, color: T.textTertiary, marginTop: 6 }}>Aparece junto al servicio en el portal de reserva (catalogo). JPG o PNG, max 5 MB.</div>
                {fotoErr && <div style={{ fontSize: 10, color: T.danger, marginTop: 4 }}>{fotoErr}</div>}
              </FormField>
              <FormField label="Categoria">
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {categorias.map(cat => {
                    const hex = categoryColorHex(cat.color);
                    const sel = categoriaId === cat.id;
                    return (
                      <button key={cat.id} className={sel ? 'cfg-chip is-active' : 'cfg-chip'} onClick={() => setCategoriaId(cat.id)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, background: sel ? `${hex}22` : 'rgba(148,163,184,0.06)', border: `1px solid ${sel ? `${hex}66` : T.border}`, color: sel ? hex : T.textSecondary, fontSize: 11, fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s ease' }}>
                        <span style={{ width: 7, height: 7, borderRadius: 999, background: hex, flexShrink: 0 }} />
                        {cat.nombre}
                      </button>
                    );
                  })}
                  <button className={categoriaId === null ? 'cfg-chip is-active' : 'cfg-chip'} onClick={() => setCategoriaId(null)}
                    style={{ padding: '6px 12px', borderRadius: 999, background: categoriaId === null ? 'rgba(148,163,184,0.18)' : 'rgba(148,163,184,0.06)', border: `1px solid ${T.border}`, color: T.textSecondary, fontSize: 11, fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s ease' }}>
                    Sin categoria
                  </button>
                  <button className="cfg-chip" onClick={() => setCreandoCategoria(v => !v)}
                    style={{ padding: '6px 12px', borderRadius: 999, background: 'transparent', border: `1px dashed ${T.borderHi}`, color: T.textTertiary, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                    + Nueva
                  </button>
                </div>
                {creandoCategoria && (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 10, padding: 10, borderRadius: 10, background: T.bg }}>
                    <STextInput value={nuevaCategoriaNombre} onChange={setNuevaCategoriaNombre} placeholder="Nombre (ej. Mechas)" width={160} />
                    {CATEGORY_COLOR_TOKENS.map(token => (
                      <button key={token} className="cfg-swatch" onClick={() => setNuevaCategoriaColor(token)} title={token}
                        style={{ width: 22, height: 22, borderRadius: 999, background: categoryColorHex(token), border: nuevaCategoriaColor === token ? `2px solid ${T.text}` : '2px solid transparent', cursor: 'pointer', padding: 0 }} />
                    ))}
                    <Btn variant="primary" size="sm" onClick={async () => {
                      if (!nuevaCategoriaNombre.trim()) return;
                      const nueva = await onCreateCategoria({ nombre: nuevaCategoriaNombre.trim(), color: nuevaCategoriaColor });
                      if (nueva) {
                        setCategoriaId(nueva.id);
                        setNuevaCategoriaNombre('');
                        setCreandoCategoria(false);
                      }
                    }}>
                      Crear
                    </Btn>
                  </div>
                )}
              </FormField>
              <FormField label="Precio (EUR)">
                <STextInput value={String(precio)} onChange={setPrecio} placeholder="28" />
              </FormField>
              <FormField label="Tiempo activo (min)">
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[15, 30, 45, 60, 90].map(m => (
                    <button key={m} className={durActiva === m ? 'cfg-chip is-active' : 'cfg-chip'} onClick={() => setDurActiva(m)}
                      style={{ flex: '1 1 calc(20% - 5px)', padding: '8px 6px', borderRadius: 8, background: durActiva === m ? 'rgba(244,80,30,0.18)' : 'rgba(148,163,184,0.06)', border: `1px solid ${durActiva === m ? 'rgba(244,80,30,0.4)' : T.border}`, color: durActiva === m ? T.primaryHi : T.textSecondary, fontSize: 11, fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s ease' }}>
                      {m}
                    </button>
                  ))}
                </div>
              </FormField>
              <FormField label="Tiempo de reposo (opcional)">
                <STextInput value={String(espera)} onChange={v => setEspera(parseInt(v) || 0)} placeholder="0 min" type="number" />
                <div style={{ fontSize: 10, color: T.textTertiary, marginTop: 4 }}>Util para coloraciones donde el tinte reposa.</div>
              </FormField>
              <FormField label="Tiempo activo extra (opcional)">
                <STextInput value={String(activaExtra)} onChange={v => setActivaExtra(parseInt(v) || 0)} placeholder="0 min" type="number" />
                <div style={{ fontSize: 10, color: T.textTertiary, marginTop: 4 }}>Tiempo activo adicional tras la fase de reposo.</div>
              </FormField>

              {/* Spec 1: Constructor y previsualización de secuencia de fases */}
              <div style={{
                background: 'rgba(244,80,30,0.06)',
                border: '1px solid rgba(244,80,30,0.20)',
                borderRadius: 10,
                padding: '10px 12px',
                fontSize: 12,
              }}>
                <div style={{ fontWeight: 700, color: T.primary, marginBottom: 6 }}>
                  📐 Secuencia técnica del servicio: {durActiva + espera + activaExtra} min totales
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, height: 24, borderRadius: 6, overflow: 'hidden' }}>
                  <div style={{ flex: durActiva || 1, background: T.primary, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 10, fontWeight: 700 }}>
                    {durActiva}′ activo
                  </div>
                  {espera > 0 && (
                    <div style={{ flex: espera, background: 'rgba(0,0,0,0.12)', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: T.text, fontSize: 10, fontWeight: 700 }}>
                      {espera}′ reposo
                    </div>
                  )}
                  {activaExtra > 0 && (
                    <div style={{ flex: activaExtra, background: T.primaryHi, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 10, fontWeight: 700 }}>
                      {activaExtra}′ extra
                    </div>
                  )}
                </div>
                {espera > 0 && (
                  <div style={{ fontSize: 10.5, color: T.textSec, marginTop: 6 }}>
                    ✓ Los {espera} min de reposo se ofrecen como huecos libres para encajar otras clientas en la agenda.
                  </div>
                )}
              </div>
              <FormField label="Puesto que ocupa (opcional)">
                <SSelect
                  value={recursoTipo}
                  onChange={v => setRecursoTipo(v as TipoRecurso | '')}
                  options={[{ value: '', label: 'Ninguno' }, ...TIPOS_RECURSO.map(t => ({ value: t, label: RECURSO_LABEL[t] }))]}
                  width={200}
                />
                <div style={{ fontSize: 10, color: T.textTertiary, marginTop: 4 }}>Solo si el salon tiene ese puesto dado de alta en Puestos. Si no, no limita nada.</div>
              </FormField>
              {!!recursoTipo && (
                <FormField label="Cuando lo ocupa">
                  <Segmented
                    value={recursoFase}
                    onChange={v => setRecursoFase(v as FaseRecurso)}
                    options={[
                      { value: 'final', label: 'Tras el reposo' },
                      { value: 'completa', label: 'Toda la cita' },
                    ]}
                  />
                  <div style={{ fontSize: 10, color: T.textTertiary, marginTop: 4 }}>El lavacabezas se coge al salir del reposo; una cabina, de principio a fin.</div>
                </FormField>
              )}
              <FormField label="Antelacion minima (min)">
                <STextInput value={String(minAntelacion)} onChange={v => setMinAntelacion(parseInt(v) || 0)} placeholder="0" type="number" />
                <div style={{ fontSize: 10, color: T.textTertiary, marginTop: 4 }}>Tiempo minimo de antelacion para reservar este servicio. 0 = sin restriccion.</div>
              </FormField>

              {/* Add-ons */}
              {!isNew && (
                <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: T.textTertiary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>Add-ons opcionales</div>
                  <div style={{ fontSize: 10, color: T.textTertiary, marginBottom: 10 }}>Extras que el cliente puede anadir. Suman solo precio: no ocupan tiempo en agenda. Los marcados como <b>todo el salon</b> se ofrecen ademas en el resto de servicios.</div>

                  {!!addonError && (
                    <div style={{ fontSize: 11, color: T.danger, marginBottom: 8 }}>{addonError}</div>
                  )}

                  {addons.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                      {addons.map((a) => editingAddonId === a.id ? (
                        <div key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, background: T.bgCard, borderRadius: 8, border: '1px solid rgba(244,80,30,0.4)' }}>
                          <input className="m-input" value={editAddonNombre} onChange={e => setEditAddonNombre(e.target.value)} placeholder="Nombre" style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} />
                          <div>
                            <div style={{ fontSize: 9, color: T.textTertiary, marginBottom: 3 }}>Precio (EUR)</div>
                            <input className="m-input" value={editAddonPrecio} onChange={e => setEditAddonPrecio(e.target.value)} style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} />
                          </div>
                          {a.servicio_id === null && (
                            <div style={{ fontSize: 10, color: T.warning }}>
                              Este extra vale para todo el salon: lo que cambies aqui cambia en todos los servicios.
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            <Btn variant="ghost" size="sm" onClick={() => setEditingAddonId(null)}>Cancelar</Btn>
                            <Btn variant="primary" size="sm" disabled={!editAddonNombre.trim()} onClick={async () => {
                              if (!editAddonNombre.trim()) return;
                              const nombre = editAddonNombre.trim();
                              const precio = parseFloat(editAddonPrecio) || 0;
                              const { error } = await supabase.from('service_addons').update({ nombre, precio }).eq('id', a.id);
                              if (error) { setAddonError(errorDeAddon(error)); return; }
                              setAddons(prev => prev.map(x => x.id === a.id ? { ...x, nombre, precio } : x));
                              setEditingAddonId(null);
                              setAddonError('');
                            }}>Guardar</Btn>
                          </div>
                        </div>
                      ) : (
                        <div key={a.id}
                          onClick={() => { setEditingAddonId(a.id); setEditAddonNombre(a.nombre); setEditAddonPrecio(String(a.precio)); }}
                          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = 'rgba(244,80,30,0.4)'; }}
                          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = T.border; }}
                          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 10px', background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: 8, cursor: 'pointer', transition: 'all 0.15s ease' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{a.nombre}</span>
                            <span style={{ fontSize: 10, color: T.textTertiary }}>+{a.precio}EUR</span>
                            {a.servicio_id === null && <Badge tone="primary">Todo el salon</Badge>}
                            {!a.activo && <Badge tone="neutral">Inactivo</Badge>}
                          </div>
                          <button className="m-btn-danger" onClick={async (ev) => {
                            ev.stopPropagation();
                            // Borrar un add-on de salon lo quita de TODOS los servicios, no
                            // solo de este. Sin este aviso, quitarlo desde la ficha de un
                            // servicio parece un cambio local y no lo es.
                            if (a.servicio_id === null && typeof window !== 'undefined' &&
                                !window.confirm(`"${a.nombre}" vale para todo el salon. Si lo borras deja de ofrecerse en TODOS los servicios. Continuar?`)) return;
                            const { error } = await supabase.from('service_addons').delete().eq('id', a.id);
                            if (error) { setAddonError(errorDeAddon(error)); return; }
                            setAddons(prev => prev.filter(x => x.id !== a.id));
                            setAddonError('');
                          }}
                            style={{ background: 'none', border: 'none', color: T.danger, cursor: 'pointer', fontSize: 14, fontWeight: 700, padding: '2px 6px', borderRadius: 4 }}>
                            x
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {!addingAddon ? (
                    <button className="cfg-link" onClick={() => setAddingAddon(true)}
                      style={{ background: 'none', border: 'none', color: T.primary, fontSize: 11, fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                      + Nuevo add-on
                    </button>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, background: T.bgCard, borderRadius: 8, border: `1px solid ${T.border}` }}>
                      <input className="m-input" value={newAddonNombre} onChange={e => setNewAddonNombre(e.target.value)} placeholder="Nombre (ej: Hidratacion profunda)" style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} />
                      <div>
                        <div style={{ fontSize: 9, color: T.textTertiary, marginBottom: 3 }}>Precio (EUR)</div>
                        <input className="m-input" value={newAddonPrecio} onChange={e => setNewAddonPrecio(e.target.value)} style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} />
                      </div>
                      <div>
                        <div style={{ fontSize: 9, color: T.textTertiary, marginBottom: 3 }}>Donde se ofrece</div>
                        <Segmented
                          value={newAddonAmbito}
                          onChange={v => setNewAddonAmbito(v as 'servicio' | 'salon')}
                          options={[
                            { value: 'servicio', label: 'Solo este servicio' },
                            { value: 'salon', label: 'Todo el salon' },
                          ]}
                        />
                        <div style={{ fontSize: 10, color: T.textTertiary, marginTop: 4 }}>
                          {newAddonAmbito === 'salon'
                            ? 'Se ofrecera en todos los servicios del catalogo, y se edita desde cualquiera de ellos. Una sola linea, no una por servicio.'
                            : 'Solo aparecera al reservar o cobrar este servicio.'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <Btn variant="ghost" size="sm" onClick={() => { setAddingAddon(false); setNewAddonNombre(''); setNewAddonPrecio(''); setNewAddonAmbito('servicio'); setAddonError(''); }}>Cancelar</Btn>
                        <Btn variant="primary" size="sm" disabled={!newAddonNombre.trim()} onClick={async () => {
                          if (!newAddonNombre.trim() || !negocioId) return;
                          // duracion_min NO se manda: la columna nace en 0 (los add-ons no
                          // ocupan agenda desde el 1 sep 2026) y escribirla desde aqui solo
                          // servia para que el dato mintiera.
                          const { data, error } = await supabase.from('service_addons').insert({
                            negocio_id: negocioId,
                            servicio_id: newAddonAmbito === 'salon' ? null : service.id,
                            nombre: newAddonNombre.trim(), precio: parseFloat(newAddonPrecio) || 0,
                          }).select('id, nombre, duracion_min, precio, activo, servicio_id').single();
                          if (error || !data) { setAddonError(errorDeAddon(error)); return; }
                          setAddons(prev => [...prev, data as Addon].sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')));
                          setNewAddonNombre(''); setNewAddonPrecio(''); setNewAddonAmbito('servicio');
                          setAddingAddon(false); setAddonError('');
                        }}>Guardar</Btn>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Variantes */}
              {!isNew && (
                <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: T.textTertiary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Variantes</div>
                  <div style={{ fontSize: 10, color: T.textTertiary, marginBottom: 10 }}>Sub-tipos con diferente precio y duracion (ej: Tinte raiz, Tinte completo, Mechas).</div>

                  {variants.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                      {variants.map((v: any) => editingVarId === v.id ? (
                        <div key={v.id} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, background: T.bgCard, borderRadius: 8, border: '1px solid rgba(244,80,30,0.4)' }}>
                          <input className="m-input" value={editVarNombre} onChange={e => setEditVarNombre(e.target.value)} placeholder="Nombre variante" style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} />
                          <div style={{ display: 'flex', gap: 8 }}>
                            <div style={{ flex: 1 }}><div style={{ fontSize: 9, color: T.textTertiary, marginBottom: 3 }}>Precio (EUR)</div><input className="m-input" value={editVarPrecio} onChange={e => setEditVarPrecio(e.target.value)} style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} /></div>
                            <div style={{ flex: 1 }}><div style={{ fontSize: 9, color: T.textTertiary, marginBottom: 3 }}>Activo (min)</div><input className="m-input" value={editVarDur} onChange={e => setEditVarDur(parseInt(e.target.value) || 0)} style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} /></div>
                          </div>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <div style={{ flex: 1 }}><div style={{ fontSize: 9, color: T.textTertiary, marginBottom: 3 }}>Reposo (min)</div><input className="m-input" value={editVarEspera} onChange={e => setEditVarEspera(parseInt(e.target.value) || 0)} style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} /></div>
                            <div style={{ flex: 1 }}><div style={{ fontSize: 9, color: T.textTertiary, marginBottom: 3 }}>Extra (min)</div><input className="m-input" value={editVarExtra} onChange={e => setEditVarExtra(parseInt(e.target.value) || 0)} style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} /></div>
                          </div>
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            <Btn variant="ghost" size="sm" onClick={() => setEditingVarId(null)}>Cancelar</Btn>
                            <Btn variant="primary" size="sm" disabled={!editVarNombre.trim()} onClick={async () => {
                              if (!editVarNombre.trim()) return;
                              const { error } = await supabase.from('service_variants').update({
                                nombre: editVarNombre.trim(), precio: parseFloat(editVarPrecio) || 0,
                                duracion_activa_min: editVarDur, duracion_espera_min: editVarEspera, duracion_activa_extra_min: editVarExtra,
                              }).eq('id', v.id);
                              if (!error) {
                                setVariants(prev => prev.map(x => x.id === v.id ? { ...x, nombre: editVarNombre.trim(), precio: parseFloat(editVarPrecio) || 0, duracion_activa_min: editVarDur, duracion_espera_min: editVarEspera, duracion_activa_extra_min: editVarExtra } : x));
                                setEditingVarId(null);
                              }
                            }}>Guardar</Btn>
                          </div>
                        </div>
                      ) : (
                        <div key={v.id}
                          onClick={() => { setEditingVarId(v.id); setEditVarNombre(v.nombre); setEditVarPrecio(String(v.precio)); setEditVarDur(v.duracion_activa_min); setEditVarEspera(v.duracion_espera_min); setEditVarExtra(v.duracion_activa_extra_min); }}
                          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = 'rgba(244,80,30,0.4)'; }}
                          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = T.border; }}
                          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px', background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: 8, cursor: 'pointer', transition: 'all 0.15s ease' }}>
                          <div>
                            <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{v.nombre}</span>
                            <span style={{ fontSize: 10, color: T.textTertiary, marginLeft: 8 }}>{v.duracion_activa_min + v.duracion_espera_min + v.duracion_activa_extra_min}min -- {v.precio}EUR</span>
                          </div>
                          <button className="m-btn-danger" onClick={async (ev) => { ev.stopPropagation(); await supabase.from('service_variants').delete().eq('id', v.id); setVariants(prev => prev.filter(x => x.id !== v.id)); }}
                            style={{ background: 'none', border: 'none', color: T.danger, cursor: 'pointer', fontSize: 14, fontWeight: 700, padding: '2px 6px', borderRadius: 4 }}>
                            x
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {!addingVariant ? (
                    <button className="cfg-link" onClick={() => setAddingVariant(true)}
                      style={{ background: 'none', border: 'none', color: T.primary, fontSize: 11, fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                      + Nueva variante
                    </button>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, background: T.bgCard, borderRadius: 8, border: `1px solid ${T.border}` }}>
                      <input className="m-input" value={newVarNombre} onChange={e => setNewVarNombre(e.target.value)} placeholder="Nombre (ej: Tinte raiz)" style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} />
                      <div style={{ display: 'flex', gap: 8 }}>
                        <div style={{ flex: 1 }}><div style={{ fontSize: 9, color: T.textTertiary, marginBottom: 3 }}>Precio (EUR)</div><input className="m-input" value={newVarPrecio} onChange={e => setNewVarPrecio(e.target.value)} style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} /></div>
                        <div style={{ flex: 1 }}><div style={{ fontSize: 9, color: T.textTertiary, marginBottom: 3 }}>Activo (min)</div><input className="m-input" value={newVarDur} onChange={e => setNewVarDur(parseInt(e.target.value) || 0)} style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} /></div>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <div style={{ flex: 1 }}><div style={{ fontSize: 9, color: T.textTertiary, marginBottom: 3 }}>Reposo (min)</div><input className="m-input" value={newVarEspera} onChange={e => setNewVarEspera(parseInt(e.target.value) || 0)} style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} /></div>
                        <div style={{ flex: 1 }}><div style={{ fontSize: 9, color: T.textTertiary, marginBottom: 3 }}>Extra (min)</div><input className="m-input" value={newVarExtra} onChange={e => setNewVarExtra(parseInt(e.target.value) || 0)} style={{ ...inputStyle, padding: '8px 10px', fontSize: 12 }} /></div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <Btn variant="ghost" size="sm" onClick={() => { setAddingVariant(false); setNewVarNombre(''); setNewVarPrecio(''); setNewVarDur(30); setNewVarEspera(0); setNewVarExtra(0); }}>Cancelar</Btn>
                        <Btn variant="primary" size="sm" disabled={!newVarNombre.trim()} onClick={async () => {
                          if (!newVarNombre.trim() || !negocioId) return;
                          const { data, error } = await supabase.from('service_variants').insert({
                            negocio_id: negocioId, servicio_id: service.id,
                            nombre: newVarNombre.trim(), precio: parseFloat(newVarPrecio) || 0,
                            duracion_activa_min: newVarDur, duracion_espera_min: newVarEspera, duracion_activa_extra_min: newVarExtra,
                          }).select().single();
                          if (!error && data) {
                            setVariants(prev => [...prev, data]);
                            setNewVarNombre(''); setNewVarPrecio(''); setNewVarDur(30); setNewVarEspera(0); setNewVarExtra(0);
                            setAddingVariant(false);
                          }
                        }}>Guardar</Btn>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Precios por categoria */}
              {!isNew && (
                <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: T.textTertiary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Precios por categoria</div>
                  <div style={{ fontSize: 10, color: T.textTertiary, marginBottom: 10 }}>Precio diferente segun la categoria del profesional. Dejar vacio para usar el precio base.</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {CATEGORIAS_PROFESIONAL.map((cat) => {
                      const dbVal = catPricesDb[cat.value];
                      const inputVal = catPrices[cat.value] ?? '';
                      const changed = inputVal !== (dbVal != null ? String(dbVal) : '');
                      const isSaving = savingCatPrice === cat.value;
                      return (
                        <div key={cat.value} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ width: 110, fontSize: 11, fontWeight: 600, color: dbVal != null ? T.text : T.textTertiary, flexShrink: 0 }}>{cat.label}</div>
                          <div style={{ flex: 1 }}>
                            <input
                              value={inputVal}
                              onChange={e => setCatPrices(prev => ({ ...prev, [cat.value]: e.target.value }))}
                              onBlur={() => { if (changed) saveCatPrice(cat.value); }}
                              onKeyDown={e => { if (e.key === 'Enter' && changed) saveCatPrice(cat.value); }}
                              placeholder={String(precio || '--')}
                              style={{
                                width: '100%', padding: '6px 10px', borderRadius: 6,
                                background: T.bg, border: `1px solid ${changed ? 'rgba(244,80,30,0.4)' : T.border}`,
                                color: T.text, fontSize: 12, outline: 'none', fontFamily: 'inherit',
                                boxSizing: 'border-box' as const, transition: 'border-color 0.15s ease',
                              }}
                            />
                          </div>
                          <div style={{ width: 16, fontSize: 11, color: T.textTertiary }}>EUR</div>
                          {isSaving && <div style={{ fontSize: 10, color: T.primary, fontWeight: 600 }}>...</div>}
                          {!isSaving && dbVal != null && !changed && (
                            <div style={{ width: 12, height: 12, borderRadius: 999, background: T.success, opacity: 0.5 }} />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Reserva online y prepago */}
              <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: T.textTertiary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>Reserva y pagos</div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: T.text }}>Reservable online</div>
                    <div style={{ fontSize: 10, color: T.textTertiary }}>Visible en el portal de reservas del salon</div>
                  </div>
                  <button
                    className="cfg-switch"
                    onClick={() => setReservableOnline(!reservableOnline)}
                    style={{ padding: '11px 8px', margin: '-11px -8px', border: 'none', background: 'none', cursor: 'pointer' }}
                  >
                    <div style={{ width: 40, height: 22, borderRadius: 11, background: reservableOnline ? T.primary : 'rgba(148,163,184,0.2)', position: 'relative', transition: 'background 0.2s ease' }}>
                      <div style={{ width: 16, height: 16, borderRadius: 8, background: '#fff', position: 'absolute', top: 3, left: reservableOnline ? 21 : 3, transition: 'left 0.2s ease', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
                    </div>
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: T.text }}>Prepago requerido</div>
                    <div style={{ fontSize: 10, color: T.textTertiary }}>Cobrar senal al reservar este servicio</div>
                  </div>
                  <button
                    className="cfg-switch"
                    onClick={() => setPrepagoRequerido(!prepagoRequerido)}
                    style={{ padding: '11px 8px', margin: '-11px -8px', border: 'none', background: 'none', cursor: 'pointer' }}
                  >
                    <div style={{ width: 40, height: 22, borderRadius: 11, background: prepagoRequerido ? T.warning : 'rgba(148,163,184,0.2)', position: 'relative', transition: 'background 0.2s ease' }}>
                      <div style={{ width: 16, height: 16, borderRadius: 8, background: '#fff', position: 'absolute', top: 3, left: prepagoRequerido ? 21 : 3, transition: 'left 0.2s ease', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
                    </div>
                  </button>
                </div>

                {prepagoRequerido && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10, paddingLeft: 12, borderLeft: `2px solid rgba(245,158,11,0.3)` }}>
                    <FormField label="Porcentaje (%)">
                      <STextInput value={prepagoPorcentaje} onChange={setPrepagoPorcentaje} placeholder="Ej. 30" type="number" />
                    </FormField>
                    <FormField label="O cantidad fija (EUR)">
                      <STextInput value={prepagoCantidad} onChange={setPrepagoCantidad} placeholder="Ej. 20" type="number" />
                    </FormField>
                  </div>
                )}

                {/* Cobro despues del servicio: gated (lo construye Alexandro segun
                    informes/ARQUITECTURA_PAGOS_MECHA.md). Aqui solo el stub visual. */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, opacity: 0.6 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>Cobro despues del servicio</span>
                      <span style={{ fontSize: 9, fontWeight: 700, color: T.warning, background: 'rgba(245,158,11,0.15)', border: '1px solid rgba(245,158,11,0.35)', padding: '1px 7px', borderRadius: 999, textTransform: 'uppercase', letterSpacing: 0.4 }}>Proximamente</span>
                    </div>
                    <div style={{ fontSize: 10, color: T.textTertiary }}>Enlace o QR para que el cliente pague al terminar, ligado a su cita</div>
                  </div>
                  <div style={{ width: 40, height: 22, borderRadius: 11, background: 'rgba(148,163,184,0.2)', position: 'relative', flexShrink: 0 }}>
                    <div style={{ width: 16, height: 16, borderRadius: 8, background: 'rgba(255,255,255,0.5)', position: 'absolute', top: 3, left: 3 }} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <FormField label="Cancelacion minima (horas)">
                    <STextInput value={cancelacionHoras} onChange={setCancelacionHoras} placeholder="24" type="number" />
                  </FormField>
                  <FormField label="Categoria minima">
                    <SSelect
                      value={categoriaMinima}
                      onChange={setCategoriaMinima}
                      width="100%"
                      placeholder="Sin restriccion"
                      options={[{ value: '', label: 'Sin restriccion' }, ...CATEGORIAS_PROFESIONAL.map(c => ({ value: c.value, label: c.label }))]}
                    />
                  </FormField>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 22px', borderTop: `1px solid ${T.border}` }}>
          {isProfMode ? (
            override ? (
              <Btn variant="ghost" size="md" onClick={() => service.id && onResetOverride?.(service.id)}>
                Restablecer
              </Btn>
            ) : <span />
          ) : (
            !isNew ? (
              <Btn variant="danger" size="md" onClick={() => service.id && onDelete(service.id)}>
                Eliminar
              </Btn>
            ) : <span />
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn variant="ghost" size="md" onClick={onClose}>Cancelar</Btn>
            <Btn variant="primary" size="md" icon="check" disabled={guardando} onClick={handleSave}>
              {guardando ? 'Guardando...' : isProfMode ? `Guardar para ${prof!.nombre}` : 'Guardar servicio'}
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// CategoriasModal — CRUD de categorias de servicio (solo propietario)
// ---------------------------------------------------------------------------

const CONFIG_CATEGORY_ICONS: Record<string, (color: string, size?: number) => React.ReactNode> = {
  general: (color, size = 14) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: 'none' }}>
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  ),
  scissors: (color, size = 14) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: 'none' }}>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <line x1="9.8" y1="8.2" x2="21" y2="19" />
      <line x1="9.8" y1="15.8" x2="21" y2="5" />
    </svg>
  ),
  brush: (color, size = 14) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: 'none' }}>
      <path d="m18 11-8-8H6v4l8 8Z" />
      <path d="m6 7 1-1" />
      <path d="m9 10 1-1" />
      <path d="m14 15 4 4a2 2 0 0 0 2.8-2.8l-4-4Z" />
    </svg>
  ),
  droplet: (color, size = 14) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: 'none' }}>
      <path d="M12 22a7 7 0 0 0 7-7c0-4.3-7-11-7-11S5 10.7 5 15a7 7 0 0 0 7 7z" />
    </svg>
  ),
  sparkles: (color, size = 14) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: 'none' }}>
      <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
    </svg>
  ),
  razor: (color, size = 14) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: 'none' }}>
      <path d="M3 7h18M6 7V3h12v4M12 7v14M9 21h6" />
      <path d="M9 11h6M9 15h6" />
    </svg>
  ),
  spa: (color, size = 14) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: 'none' }}>
      <path d="M12 12c2 0 4-1 5-3a6 6 0 0 0-10 0c1 2 3 3 5 3Z" />
      <path d="M12 12c-2 0-4 1-5 3a6 6 0 0 0 10 0c-1-2-3-3-5-3Z" />
      <path d="M12 2a15 15 0 0 0-3 10 15 15 0 0 0 3 10 15 15 0 0 0 3-10A15 15 0 0 0 12 2Z" />
    </svg>
  ),
  star: (color, size = 14) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  ),
};

function CategoriasModal({ categorias, services, onClose, onSave, onDelete, onReorder }: {
  categorias: CategoriaServicio[];
  services: Servicio[];
  onClose: () => void;
  onSave: (input: { id?: string; nombre: string; color: string; icono?: string }) => Promise<CategoriaServicio | null>;
  onDelete: (id: string) => Promise<void>;
  onReorder: (orderedIds: string[]) => Promise<void>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState('');
  const [color, setColor] = useState<CategoryColorToken>('primary');
  const [icono, setIcono] = useState<string>('general');

  function startEdit(cat: CategoriaServicio) {
    setEditingId(cat.id);
    setCreando(false);
    setNombre(cat.nombre);
    setColor((cat.color as CategoryColorToken) || 'primary');
    setIcono(cat.icono || 'general');
  }
  function startCreate() {
    setEditingId(null);
    setCreando(true);
    setNombre('');
    setColor('primary');
    setIcono('general');
  }
  function cancelarForm() {
    setEditingId(null);
    setCreando(false);
  }
  async function guardar() {
    if (!nombre.trim()) return;
    await onSave({ id: editingId ?? undefined, nombre: nombre.trim(), color, icono });
    cancelarForm();
  }
  function mover(idx: number, dir: -1 | 1) {
    const dest = idx + dir;
    if (dest < 0 || dest >= categorias.length) return;
    const ids = categorias.map(c => c.id);
    [ids[idx], ids[dest]] = [ids[dest], ids[idx]];
    onReorder(ids);
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(11,18,32,0.65)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'grid', placeItems: 'center', zIndex: 100, padding: 24 }}>
      <div style={{ width: 460, maxWidth: '100%', maxHeight: '85vh', background: T.bgPanel, border: `1px solid ${T.borderHi}`, borderRadius: 18, boxShadow: '0 30px 80px rgba(0,0,0,0.6), 0 0 0 1px rgba(244,80,30,0.15)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 22px', paddingBottom: 0 }}>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: T.text }}>Categorias de servicio</h3>
          <button
            className="m-btn-icon m-btn-icon-close"
            onClick={onClose}
            style={{ width: 32, height: 32, borderRadius: 8, background: T.bgCard, border: `1px solid ${T.border}`, color: T.textSecondary, display: 'grid', placeItems: 'center', cursor: 'pointer', fontSize: 16 }}
          >x</button>
        </div>
        <div style={{ overflowY: 'auto', flex: 1, padding: '18px 22px 22px' }}>
          <div style={{ fontSize: 12, color: T.textSecondary, marginBottom: 14, lineHeight: 1.5 }}>
            Agrupan tus servicios con un color e icono para que se vean organizados al crear una cita,
            en el catalogo y en la reserva online.
          </div>
          {categorias.length === 0 && (
            <div style={{ fontSize: 12, color: T.textSecondary, marginBottom: 12 }}>Aun no hay categorias. Crea la primera.</div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 14 }}>
            {categorias.map((cat, idx) => {
              const hex = categoryColorHex(cat.color);
              const count = services.filter(s => s.categoria_id === cat.id).length;
              return (
                <div key={cat.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 4px', borderBottom: idx < categorias.length - 1 ? `1px solid ${T.border}` : 'none' }}>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <button className="m-btn-icon" onClick={() => mover(idx, -1)} disabled={idx === 0}
                      style={{ background: 'none', border: 'none', color: idx === 0 ? T.textMuted : T.textTertiary, cursor: idx === 0 ? 'default' : 'pointer', padding: 0, lineHeight: 1, fontSize: 12 }}>^</button>
                    <button className="m-btn-icon" onClick={() => mover(idx, 1)} disabled={idx === categorias.length - 1}
                      style={{ background: 'none', border: 'none', color: idx === categorias.length - 1 ? T.textMuted : T.textTertiary, cursor: idx === categorias.length - 1 ? 'default' : 'pointer', padding: 0, lineHeight: 1, fontSize: 12 }}>v</button>
                  </div>
                  <div style={{ width: 28, height: 28, borderRadius: 8, background: hex + '20', display: 'grid', placeItems: 'center', color: hex, flexShrink: 0 }}>
                    {CONFIG_CATEGORY_ICONS[cat.icono || 'general']?.(hex, 16) || CONFIG_CATEGORY_ICONS.general(hex, 16)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{cat.nombre}</div>
                    <div style={{ fontSize: 10, color: T.textTertiary }}>{count} servicio{count === 1 ? '' : 's'}</div>
                  </div>
                  <IconBtn icon="edit" size={28} onClick={() => startEdit(cat)} title="Editar" />
                  <IconBtn icon="trash" size={28} tone="danger" onClick={() => onDelete(cat.id)} title="Eliminar" />
                </div>
              );
            })}
          </div>

          {(creando || editingId) ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14, padding: 12, borderRadius: 12, background: T.bg, border: `1px solid ${T.border}` }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: T.text }}>{editingId ? 'Editar Categoría' : 'Nueva Categoría'}</div>
              
              <STextInput value={nombre} onChange={setNombre} placeholder="Nombre (ej. Mechas)" width="100%" />
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
                <div style={{ fontSize: 10, letterSpacing: 0.5, color: T.textTertiary, textTransform: 'uppercase', fontWeight: 600 }}>Color de la categoría</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {CATEGORY_COLOR_TOKENS.map(token => (
                    <button key={token} type="button" className="cfg-swatch" onClick={() => setColor(token)} title={token}
                      style={{ width: 22, height: 22, borderRadius: 999, background: categoryColorHex(token), border: color === token ? `2px solid ${T.text}` : '2px solid transparent', cursor: 'pointer', padding: 0 }} />
                  ))}
                </div>
              </div>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%', marginBottom: 4 }}>
                <div style={{ fontSize: 10, letterSpacing: 0.5, color: T.textTertiary, textTransform: 'uppercase', fontWeight: 600 }}>Icono de la categoría</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {Object.keys(CONFIG_CATEGORY_ICONS).map(iconToken => {
                    const iconFn = CONFIG_CATEGORY_ICONS[iconToken];
                    const active = icono === iconToken;
                    const hex = categoryColorHex(color);
                    return (
                      <button
                        key={iconToken}
                        type="button"
                        className={active ? 'cfg-chip is-active' : 'cfg-chip'}
                        onClick={() => setIcono(iconToken)}
                        title={iconToken === 'general' ? 'General' : iconToken === 'scissors' ? 'Corte' : iconToken === 'brush' ? 'Color' : iconToken === 'droplet' ? 'Lavado' : iconToken === 'sparkles' ? 'Uñas' : iconToken === 'razor' ? 'Barba' : iconToken === 'spa' ? 'Masaje' : 'Especial'}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          background: active ? hex + '20' : T.bgCard,
                          border: active ? `2px solid ${hex}` : `1px solid ${T.border}`,
                          cursor: 'pointer',
                          display: 'grid',
                          placeItems: 'center',
                          color: active ? hex : T.textSecondary,
                          transition: 'all 0.15s ease',
                          padding: 0,
                        }}
                      >
                        {iconFn(active ? hex : T.textSecondary, 16)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
                <Btn variant="ghost" size="sm" onClick={cancelarForm}>Cancelar</Btn>
                <Btn variant="primary" size="sm" onClick={guardar}>{editingId ? 'Guardar' : 'Crear'}</Btn>
              </div>
            </div>
          ) : (
            <Btn variant="soft" size="md" icon="plus" onClick={startCreate}>Nueva categoria</Btn>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// FormField helper
// ---------------------------------------------------------------------------

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 10, letterSpacing: 1.2, color: T.textTertiary, textTransform: 'uppercase', fontWeight: 600, marginBottom: 6 }}>{label}</div>
      {children}
    </div>
  );
}
