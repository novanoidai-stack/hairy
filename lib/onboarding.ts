// Pasos del checklist de puesta en marcha, que solo queda en la app nativa. En web lo que
// falta lo dice la lista de Inicio (lib/inicio/falta.ts), y por eso ahi ONBOARDING_STEPS
// va vacio: quien aun lo recorre, como el boton de la agenda, deja de mostrar nada sin
// tener que tocarlo. Dos listas con cuentas distintas en la misma pantalla es justo la
// doble capa que Inicio viene a quitar.
//
// Definicion estatica y ordenada por NECESIDAD OBJETIVA de operar (no por valor de
// producto). El estado "hecho" de cada paso NO se guarda a mano: lo calcula
// useOnboardingStatus leyendo los datos reales del negocio.

import { Platform } from 'react-native';
import { voz } from './negocio/voz';

export type OnboardingLevel = 'imprescindible' | 'necesario' | 'recomendado';

export type OnboardingStepId =
  | 'servicios'
  | 'equipo'
  | 'horarios_profesional'
  | 'horario_salon'
  | 'datos_negocio'
  | 'reserva_online'
  | 'fotos_servicios'
  | 'notificaciones';

export interface OnboardingStepDef {
  id: OnboardingStepId;
  titulo: string;
  // Que es y por que importa (cara al usuario, 1-2 lineas).
  porque: string;
  nivel: OnboardingLevel;
  icon: string;            // clave en OnboardingIcons
  cta: string;             // texto del boton de accion
  pathname: string;        // destino expo-router
  params?: Record<string, string>;
}

// El "nucleo": completar estos cinco = salon operativo. Cuando estan todos hechos,
// la tarjeta de Avisos desaparece sola. Los recomendados no bloquean esa desaparicion.
export const CORE_STEP_IDS: OnboardingStepId[] = [
  'servicios',
  'equipo',
  'horarios_profesional',
  'horario_salon',
  'datos_negocio',
];

const PASOS_NATIVOS: OnboardingStepDef[] = [
  {
    id: 'servicios',
    titulo: 'Crea tus servicios',
    porque: 'Cada cita es un servicio. Sin al menos uno no puedes dar citas ni cobrar.',
    nivel: 'imprescindible',
    icon: 'scissors',
    cta: 'Crear servicios',
    pathname: '/(tabs)/configuracion',
    params: { tab: 'servicios' },
  },
  {
    id: 'equipo',
    titulo: 'Da de alta tu equipo',
    porque: 'Cada persona es una columna de la agenda. Hace falta al menos una.',
    nivel: 'imprescindible',
    icon: 'users',
    cta: 'Gestionar equipo',
    pathname: '/(tabs)/equipo',
  },
  {
    id: 'horarios_profesional',
    titulo: 'Pon el horario de cada persona',
    porque: 'De aquí salen los huecos reservables. Sin horario, la agenda no sabe cuándo hay sitio con esa persona.',
    nivel: 'imprescindible',
    icon: 'clock',
    cta: 'Configurar horarios',
    pathname: '/(tabs)/equipo',
    params: { focus: 'horarios' },
  },
  {
    id: 'horario_salon',
    titulo: 'Marca cuándo abres',
    porque: 'Ordena la agenda y limita la reserva online a tu horario real.',
    nivel: 'necesario',
    icon: 'calendar',
    cta: 'Configurar horario',
    pathname: '/(tabs)/configuracion',
    params: { tab: 'horarios' },
  },
  {
    id: 'datos_negocio',
    titulo: 'Completa los datos del negocio',
    porque: 'Nombre, dirección y teléfono aparecen en el portal de reserva, en los mensajes y en el ticket.',
    nivel: 'necesario',
    icon: 'store',
    cta: 'Completar datos',
    pathname: '/(tabs)/configuracion',
    params: { tab: 'general' },
  },
  {
    id: 'reserva_online',
    titulo: 'Activa la reserva online',
    porque: voz('Tu página de reservas, con enlace y QR, para que pidan cita solas a cualquier hora.', 'Tu página de reservas, con enlace y QR, para que pidan cita solos a cualquier hora.'),
    nivel: 'recomendado',
    icon: 'globe',
    cta: 'Activar reserva',
    pathname: '/(tabs)/configuracion',
    params: { tab: 'reserva' },
  },
  {
    id: 'fotos_servicios',
    titulo: 'Sube fotos a tus servicios',
    porque: 'El portal funciona sin fotos, pero con ellas entra por los ojos.',
    nivel: 'recomendado',
    icon: 'image',
    cta: 'Añadir fotos',
    pathname: '/(tabs)/configuracion',
    params: { tab: 'servicios' },
  },
  {
    id: 'notificaciones',
    titulo: 'Activa los recordatorios por WhatsApp',
    porque: 'Confirmación y recordatorio automáticos: reducen los plantones.',
    nivel: 'recomendado',
    icon: 'message',
    cta: 'Activar avisos',
    pathname: '/(tabs)/configuracion',
    params: { tab: 'notificaciones' },
  },
];

export const ONBOARDING_STEPS: OnboardingStepDef[] = Platform.OS === 'web' ? [] : PASOS_NATIVOS;

export const isCoreStep = (id: OnboardingStepId) => CORE_STEP_IDS.includes(id);
