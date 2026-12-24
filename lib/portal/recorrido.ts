// Los pasos del recorrido: que se cuenta y que pantalla se ensena en cada uno. Lo lee quien lleva el negocio, no su
// publico, y por eso aqui si se dice lo que esta cerrado y por que. Los numeros salen de la cuenta, nunca de aqui.
import { ORIGEN_GENERAL } from '../negocio/enlaces.ts';
import type { CondicionesRed, DatosDomicilio } from './redDomicilio';

export interface DatosRecorrido extends DatosDomicilio {
  /** Su equipo va a casas, y se puede reservar desde la web. */
  aCasa: boolean;
}

export interface Paso {
  id: string;
  titulo: string;
  texto: string;
  /** Que hay que tocar en la pantalla. */
  toca?: string;
  /** Lo que todavia no se puede abrir al publico, y por que. */
  aviso?: string;
  /** Una pagina de su propia web, para tocarla. */
  marco?: string;
  /** Una pantalla del programa: vive en otra direccion y no se puede meter en un marco. */
  imagen?: { src: string; alt: string };
  enlace?: { href: string; texto: string };
  vista?: 'indice' | 'certificado' | 'cuota' | 'estado';
}

export const euros = (cents: number): string =>
  `${(cents / 100).toLocaleString('es-ES', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2, useGrouping: true })} €`;

/** La llave del club viaja en la almohadilla de la direccion: no sale del navegador. */
const llaveDe = (almohadilla: string) => (/^#[0-9a-f]{24,64}$/i.test(almohadilla) ? almohadilla : '');

const programa = (resto: string) => ({ href: `${ORIGEN_GENERAL}/demo.html?share=1${resto}`, texto: 'Abrir uno de ejemplo' });

function pasosDeLaRed(red: CondicionesRed): Paso[] {
  return [
    {
      id: 'barberos', titulo: 'Barberos con tu certificado', marco: '/domicilio?ejemplo=1',
      texto: 'Además de tu equipo, barberos por su cuenta que van a casas con tu certificado. La gente pone su código postal y ve quién va, cuánto cobra y cuándo puede.',
      toca: 'Escribe tu código postal y pulsa «Ver quién va».',
    },
    { id: 'certificado', titulo: 'Cómo se consigue el certificado', vista: 'certificado', texto: 'Lo das tú, y tú lo quitas cuando quieras. Sin él, nadie sale en tu web.' },
    {
      id: 'cuota', titulo: 'La mensualidad', vista: 'cuota',
      texto: `Cada barbero con certificado paga ${euros(red.cuota_cents)} al mes. Mueve la barra y mira cuánto suma.`,
    },
    {
      id: 'panel', titulo: 'Desde dónde lo llevas', enlace: programa('&red=1&tipo=barberia'),
      imagen: { src: '/assets/recorrido/panel.webp', alt: 'El programa, con los barberos que quieren entrar, los que tienen certificado y quién paga' },
      texto: 'Entras en el programa y ves quién quiere entrar, quién pide la prueba y quién ha pagado. «Tu sello» es el certificado. Los de la imagen son inventados.',
    },
  ];
}

export function pasosDe(datos: DatosRecorrido, almohadilla: string): Paso[] {
  const { paginas, red } = datos;
  const club = (ver?: string) => `/club${ver ? `?ver=${ver}` : ''}${llaveDe(almohadilla)}`;
  const deClub: Paso[] = !paginas.club ? [] : [
    {
      id: 'fichas', titulo: 'Las fichas', marco: club(),
      texto: 'Con cada pago se ganan fichas, y se cambian por premios. Los premios los eliges tú, y cada uno tiene un tope al mes para que no se te vaya de las manos.',
      toca: 'Mira tus fichas y los premios que hay.',
    },
    {
      id: 'sobres', titulo: 'Los sorteos: sobres con cartas', marco: club('sobres'),
      texto: 'Con las visitas se ganan sobres. Dentro salen fichas y cartas de una colección.',
      toca: 'Abre uno de tus sobres.',
      aviso: 'De momento solo lo puede probar tu equipo. En Madrid, un sorteo así hay que comunicarlo antes a la Comunidad.',
    },
    {
      id: 'mesa', titulo: 'La ruleta y el juego de cartas', marco: club('mesa'),
      texto: 'Se juega con fichas, nunca con dinero.',
      toca: 'Haz una tirada.',
      aviso: 'Solo lo puede probar tu equipo. En Madrid la ruleta es de los casinos y no se puede abrir al público.',
    },
  ];
  return [
    { id: 'inicio', titulo: `Lo nuevo de ${datos.nombre ?? 'tu negocio'}`, vista: 'indice', texto: 'Un paseo de cinco minutos. Las pantallas son las de verdad, así que tócalas.' },
    {
      id: 'web', titulo: 'Tu web', marco: '/inicio',
      texto: 'Servicios, precios, horario y el botón de reservar. Es la dirección que irá en Instagram el día que la estrenes.',
      toca: 'Baja por la página.',
    },
    ...(datos.aCasa ? [{
      id: 'a-casa', titulo: 'Cortes a domicilio', marco: '/reservar',
      texto: 'Quien reserva elige si va al local o si vais a su casa. En casa solo salen las horas en las que da tiempo a ir y volver, y el viaje se suma al precio.',
      toca: 'Elige un corte y pulsa «A domicilio». No llegues a confirmar: la cita sería de verdad.',
    }] : []),
    {
      id: 'agenda', titulo: 'Tu agenda', enlace: programa(datos.tipo === 'barberia' ? '&tipo=barberia' : ''),
      imagen: { src: '/assets/recorrido/agenda.webp', alt: 'La agenda de un día en el móvil, con un corte a domicilio y el tiempo del viaje' },
      texto: 'Lo que se reserva en la web aparece aquí solo. Si es en una casa, la agenda guarda también el rato de ir y volver.',
    },
    ...deClub,
    {
      id: 'tienda', titulo: 'La tienda de cartas', marco: '/tienda?ejemplo=1',
      texto: 'Lo que vendes en el mostrador, también en la web. Se aparta con un toque, y se recoge y se paga en el local.',
      toca: 'Aparta una carta.',
    },
    ...(red ? pasosDeLaRed(red) : []),
    { id: 'estado', titulo: 'Qué falta para abrirlo todo', vista: 'estado', texto: 'Lo que ya está en marcha y lo que necesitamos de ti.' },
  ];
}

export function loQueFunciona({ paginas, red, aCasa }: DatosRecorrido): string[] {
  return [
    'Tu web',
    paginas.reservar && (aCasa ? 'Reservar en el local o en casa' : 'Reservar en el local'),
    paginas.club && 'El club, con sus fichas y sus premios',
    paginas.tienda && 'La tienda',
    paginas.domicilio && 'Los barberos con tu certificado',
    red?.admite && !paginas.domicilio && 'Los barberos ya pueden pedir tu certificado',
  ].filter((x): x is string => !!x);
}

/** Lo que solo puede dar el negocio: que hace falta y para que. */
export function loQueFalta({ paginas, red, aCasa }: DatosRecorrido): [string, string][] {
  const falta: ([string, string] | false)[] = [
    ['Una sola agenda', 'Si ahora apuntas las citas en otro sitio, las dos no se ven entre sí y se pueden pisar. Elige el día del cambio y repasa el horario antes de repartir la web.'],
    [aCasa ? 'Tus números' : 'Tus premios', aCasa
      ? 'Cuánto cobras por ir a una casa, a qué barrios vas y qué premios das en el club. Ahora hay unos puestos de prueba.'
      : 'Qué premios das en el club y cuántas fichas cuesta cada uno.'],
    !paginas.tienda && ['Las cartas que vendes', 'Nombre, precio, foto y cuántas hay. Con la primera, la tienda se abre sola.'],
    !!red && ['Un enlace de pago', 'Para que los barberos te paguen la prueba y la mensualidad.'],
    !!red && !paginas.domicilio && ['El primer barbero', 'Con el primero que tenga certificado se abre esa parte de la web.'],
    paginas.club && ['Permiso para los sobres', 'Tu gestoría tiene que comunicar el sorteo a la Comunidad de Madrid. La ruleta se queda solo para tu equipo.'],
  ];
  return falta.filter((x): x is [string, string] => !!x);
}
