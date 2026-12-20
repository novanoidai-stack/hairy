// Que hacer con lo que contesta el servidor al reservar. La clienta nunca lee un texto de SQL:
// cada motivo tiene su frase y, sobre todo, su salida.

export type MotivoReserva =
  | 'hueco'      // la hora ya no vale: vuelve a elegir, con lo escrito intacto
  | 'captcha'    // la verificacion fallo o caduco: otra vez
  | 'limite'     // demasiados intentos seguidos
  | 'max_citas'  // ya tiene varias citas pendientes
  | 'saturado'   // el salon ha llegado a su tope de reservas por hora
  | 'bloqueado'  // el salon no admite reservas online de esta clienta
  | 'telefono'
  | 'nombre'
  | 'catalogo'   // el servicio o la profesional han cambiado mientras elegia
  | 'cerrado'    // el salon ya no admite reservas online
  | 'direccion'  // a domicilio: falta la direccion o el codigo postal
  | 'zona'       // a domicilio: el salon no va a ese codigo postal
  | 'sin_domicilio' // el salon ha dejado de reservar a domicilio por internet
  | 'red'
  | 'generico';

const REGLAS: [RegExp, MotivoReserva][] = [
  // Quien solo va a domicilio ha dejado de atender en el salon mientras elegia: como un catalogo cambiado.
  [/no atiende en el salon/i, 'catalogo'],
  // Los del domicilio, antes que nada: «no hace citas a domicilio» no es un catalogo cambiado.
  [/fuera de la zona/i, 'zona'],
  [/direccion|codigo postal/i, 'direccion'],
  [/a domicilio/i, 'sin_domicilio'],
  [/hueco|ocupad|no esta disponible$|horario|antelacion|mismo dia|cerrado ese dia|no cabe/i, 'hueco'],
  [/verificaci/i, 'captcha'],
  [/demasiados intentos/i, 'limite'],
  [/(varias|muchas) citas pendientes/i, 'max_citas'],
  [/no esta disponible en este momento/i, 'saturado'],
  [/no es posible completar/i, 'bloqueado'],
  [/tel[eé]fono/i, 'telefono'],
  [/indica tu nombre/i, 'nombre'],
  [/no reservable|no valido|no realiza/i, 'catalogo'],
  [/portal no disponible|reserva online no esta disponible temporalmente/i, 'cerrado'],
];

export function clasificarErrorReserva(mensaje: string): MotivoReserva {
  // El orden importa: «La reserva online no esta disponible en este momento» no es un hueco.
  if (/no esta disponible en este momento/i.test(mensaje)) return 'saturado';
  if (/temporalmente/i.test(mensaje)) return 'cerrado';
  for (const [patron, motivo] of REGLAS) if (patron.test(mensaje)) return motivo;
  return 'generico';
}
