// Lo comun a las paginas de la web de un negocio: cabecera, pie y avisos de carga.
import { textosDe } from './base';

const ES = {
  menu: 'Menú',
  inicio: 'Inicio',
  reservar: 'Reservar',
  club: 'Club',
  domicilio: 'A domicilio',
  llamar: 'Llamar',
  como_llegar: 'Cómo llegar',
  privacidad: 'Privacidad',
  equipo: 'Acceso del equipo',
  no_existe_titulo: 'Esta página no está abierta',
  no_existe_texto: 'Puede que la dirección tenga alguna letra cambiada, o que ahora mismo esté cerrada.',
  sin_red_titulo: 'No hay conexión',
  sin_red_texto: 'Mira tu wifi o tus datos y vuelve a intentarlo.',
  reintentar: 'Reintentar',
};

const EN: Record<keyof typeof ES, string> = {
  menu: 'Menu',
  inicio: 'Home',
  reservar: 'Book',
  club: 'Club',
  domicilio: 'At your place',
  llamar: 'Call',
  como_llegar: 'Directions',
  privacidad: 'Privacy',
  equipo: 'Staff login',
  no_existe_titulo: 'This page isn’t open',
  no_existe_texto: 'The address may have a typo, or it may be closed right now.',
  sin_red_titulo: 'You’re offline',
  sin_red_texto: 'Check your wifi or mobile data and try again.',
  reintentar: 'Try again',
};

export const textosSitio = (idioma?: string | null) => textosDe(ES, EN, idioma);
