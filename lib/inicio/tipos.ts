// La forma de lo que se va contestando en Inicio. Todo esto vive en un BORRADOR
// (localStorage y una copia en negocio_config) y no toca las tablas de verdad hasta
// el final, en un solo sitio (guardar.ts). Por eso se puede contestar sin conexion,
// volver atras sin dejar basura y abandonar a mitad sin dejar el salon a medias.

import type { TipoNegocio } from '../negocio/perfil';

export type PasoId = 'salon' | 'equipo' | 'servicios' | 'horario' | 'clientas';

export const PASOS: readonly PasoId[] = ['salon', 'equipo', 'servicios', 'horario', 'clientas'];

// El mismo tipo que usa el perfil del negocio: lo que se elige aqui decide el vocabulario y los modulos.
export type TipoSalon = TipoNegocio;

export interface SalonBorrador {
  nombre: string;
  direccion: string;
  telefono: string;
  ciudad: string;
  provincia: string;
  codigoPostal: string;
  web: string;
  lat: number | null;
  lng: number | null;
  tipo: TipoSalon | null;
}

export interface PersonaBorrador {
  id: string;
  nombre: string;
  // La ficha del propio dueno: se une a su cuenta por profesionales.profile_id.
  esTitular: boolean;
  // Fila real, si ya existe. Sin esto, volver a guardar duplicaria la persona.
  dbId?: string;
  // La ha dado de alta Inicio. A quien ya tenia su horario a mano no se le pisa nunca.
  creadaAqui?: boolean;
}

// Un servicio se escribe en los tres tramos de siempre (activa, reposo, activa). Es lo
// que usan 169 de los 183 servicios reales: la secuencia de `servicios.fases` solo hace
// falta con dos reposos, y eso no se decide en una puesta en marcha.
export interface ServicioBorrador {
  id: string;
  nombre: string;
  // Duracion total. Sin reposo, todo es trabajo.
  minutos: number;
  // Null = la carta no lo decia. Se pide antes de seguir: un 0 en el portal engana.
  precio: number | null;
  categoria: string;
  // Tramos, solo si tiene reposo. antes + reposo + despues === minutos.
  antes: number | null;
  reposo: number | null;
  despues: number | null;
  // De donde salio el reposo: lo propone quien sabe, lo decide la duena.
  reposoOrigen: 'plantilla' | 'heuristica' | 'ia' | 'manual' | null;
  dbId?: string;
}

export interface DiaHorario {
  abierto: boolean;
  apertura: string | null;
  cierre: string | null;
  pausaInicio: string | null;
  pausaFin: string | null;
}

// Siete dias con 0 = LUNES, igual que negocio_horarios. La conversion a
// horarios_profesional (0 = domingo) vive en horario.ts y en ningun otro sitio.
export type SemanaHorario = DiaHorario[];

export interface ClientaBorrador {
  id: string;
  nombre: string;
  telefono: string;
  email: string;
  notas: string;
  dbId?: string;
}

export interface CitaBorrador {
  id: string;
  clienta: string;
  telefono: string;
  servicio: string;
  profesional: string;
  fecha: string; // YYYY-MM-DD
  hora: string; // HH:MM
  elegida: boolean;
  dbId?: string;
}

export interface Borrador {
  version: 1;
  paso: PasoId;
  salon: SalonBorrador;
  equipoModo: 'solo' | 'varios' | null;
  personas: PersonaBorrador[];
  servicios: ServicioBorrador[];
  origenServicios: 'foto' | 'plantilla' | 'manual' | 'existente' | null;
  horario: SemanaHorario;
  // El horario se ha tocado o aceptado: mientras no, se le dice al preparar el salon
  // que es el de partida y no hace falta sobreescribir el de un salon ya montado.
  horarioTocado: boolean;
  clientasModo: 'importar' | 'sin' | null;
  clientas: ClientaBorrador[];
  citas: CitaBorrador[];
  // Ya estan en la tabla: se cuentan y salen del borrador, que no tiene por que seguir
  // llevando datos personales de un sitio a otro.
  clientasGuardadas: number;
  // Filas de verdad que se han quitado de la lista despues de haberse guardado.
  quitados: { servicios: string[]; personas: string[] };
  privacidadAceptada: boolean;
  actualizado: number;
}

// Lo que la lectura de un documento devuelve ya saneado.
export interface LecturaDocumento {
  estado: 'bien' | 'ilegible' | 'sin_conexion' | 'fallo';
  resumen: string;
  avisos: string[];
  servicios: ServicioBorrador[];
  personas: string[];
  clientas: ClientaBorrador[];
  citas: CitaBorrador[];
  mensaje?: string;
}

export interface SugerenciaSalon {
  nombre: string;
  direccion: string;
  ciudad: string;
  provincia: string;
  telefono: string;
  web: string;
  lat: number | null;
  lng: number | null;
}

// Propuesta de tiempos de la edge tecnificar-catalogo, ya recortada a lo que se usa.
export interface PropuestaTiempos {
  id: string;
  duracion_activa_min: number;
  duracion_espera_min: number;
  fases?: { tipo: string; min: number }[] | null;
  confianza?: string;
}
