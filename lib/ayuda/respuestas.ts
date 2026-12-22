// La ayuda de Mecha: respuestas cortas a lo que la gente pregunta de verdad. Sustituye a
// los manuales por pagina, a las preguntas frecuentes y a los tours: una sola fuente, que
// se busca. Cada respuesta dice que hacer y, si se puede, lleva hasta alli.
//
// Reglas: dos frases, sin capturas (caducan con cada rediseno) y solo lo que el producto
// hace hoy. Lo fiscal, como en LENGUAJE.md: «libro de tickets encadenado».

import { voz } from '../negocio/voz';
import { local } from '../negocio/local';

export interface Accion {
  texto: string;
  pathname: string;
  params?: Record<string, string>;
}

export interface Respuesta {
  id: string;
  pregunta: string;
  respuesta: string;
  // Las palabras con las que se pregunta y no salen en el texto.
  claves: string;
  accion?: Accion;
}

const AJUSTES = '/(tabs)/configuracion';
const ajustes = (texto: string, tab: string): Accion => ({ texto, pathname: AJUSTES, params: { tab } });

export const RESPUESTAS: Respuesta[] = [
  // Empezar
  { id: 'enlace', pregunta: '¿Dónde está mi enlace de reservas?', respuesta: 'En Ajustes, en Reserva online. Cópialo y ponlo en la bio de Instagram, en Google o en tu WhatsApp, o imprime el QR para el mostrador.', claves: 'link url portal web instagram qr compartir reservar online', accion: ajustes('Ir a Reserva online', 'reserva') },
  { id: 'importar', pregunta: '¿Cómo traigo mis datos de otro programa?', respuesta: 'Sube lo que exporte tu programa, un Excel, un PDF o una foto. Antes de guardar se revisa todo fila a fila.', claves: 'booksy treatwell fresha migrar migracion importar excel csv pasar cambiar de programa', accion: ajustes('Traer mis datos', 'migracion_magica') },
  { id: 'clientas-foto', pregunta: voz('¿Puedo pasar mis clientas desde una foto de la libreta?', '¿Puedo pasar mis clientes desde una foto de la libreta?'), respuesta: 'Sí. Haz la foto de frente y con luz: salen los nombres, los teléfonos y las citas que se lean, para revisarlos antes de guardar.', claves: 'libreta agenda papel foto importar clientes', accion: { texto: voz('Traer a mis clientas', 'Traer a mis clientes'), pathname: '/inicio', params: { paso: 'clientas', solo: '1' } } },
  { id: 'horario-salon', pregunta: local('¿Cómo cambio el horario del salón?'), respuesta: 'Pinta la semana en Ajustes, en Horarios. Las pausas de mediodía y los días cerrados se marcan ahí mismo.', claves: 'abrir cerrar apertura cierre festivo vacaciones mediodia horas', accion: ajustes('Ir a Horarios', 'horarios') },
  { id: 'horario-persona', pregunta: '¿Cómo pongo un horario distinto a una persona?', respuesta: 'En Equipo, abre su ficha y cambia sus turnos. Su columna en la agenda y sus huecos del portal siguen ese horario.', claves: 'turno jornada profesional trabajador empleada horas', accion: { texto: 'Ir a Equipo', pathname: '/(tabs)/equipo' } },
  { id: 'servicio-nuevo', pregunta: '¿Cómo añado o cambio un servicio?', respuesta: 'En Ajustes, en Servicios. Cada uno lleva su precio, su duración y, si tiene, su tiempo de reposo.', claves: 'precio tarifa carta duracion catalogo crear editar', accion: ajustes('Ir a Servicios', 'servicios') },
  { id: 'reposo', pregunta: '¿Qué es el tiempo de reposo?', respuesta: 'El rato en que el color actúa solo y tú quedas libre. Mecha lo guarda en el servicio y en ese hueco deja poner otra cita.', claves: 'tinte espera fases activa pausa hueco tiempo muerto', accion: ajustes('Ir a Servicios', 'servicios') },

  // Agenda
  { id: 'nueva-cita', pregunta: '¿Cómo creo una cita?', respuesta: voz('Pulsa un hueco de la agenda o Nueva cita. Elige clienta y servicio: la hora y la persona ya vienen del hueco.', 'Pulsa un hueco de la agenda o Nueva cita. Elige cliente y servicio: la hora y la persona ya vienen del hueco.'), claves: 'reservar apuntar anadir crear cita agenda', accion: { texto: 'Ir a la agenda', pathname: '/(tabs)' } },
  { id: 'mover-cita', pregunta: '¿Cómo muevo o cambio una cita?', respuesta: 'Arrástrala a otra hora o a otra persona. También puedes abrirla y cambiar los datos desde su ficha.', claves: 'cambiar hora reagendar arrastrar editar', accion: { texto: 'Ir a la agenda', pathname: '/(tabs)' } },
  { id: 'cancelar-cita', pregunta: '¿Cómo cancelo una cita o marco que no vino?', respuesta: voz('Abre la cita y elige Cancelar o No se presentó. Queda en el historial de la clienta.', 'Abre la cita y elige Cancelar o No se presentó. Queda en el historial del cliente.'), claves: 'anular borrar no show plantón falta noshow', accion: { texto: 'Ir a la agenda', pathname: '/(tabs)' } },
  { id: 'bloqueo', pregunta: '¿Cómo bloqueo un hueco?', respuesta: 'Pulsa el hueco en la agenda y elige bloquear. Sirve para descansos, reuniones, formación o vacaciones.', claves: 'descanso ausencia vacaciones cerrar hueco reunion formacion', accion: { texto: 'Ir a la agenda', pathname: '/(tabs)' } },
  { id: 'lista-espera', pregunta: '¿Cómo funciona la lista de espera?', respuesta: 'Apunta a quien quiere un hueco y, cuando se libere uno, ponle la cita desde la lista. Entra en el plan Estudio.', claves: 'espera hueco libre cancelacion', accion: { texto: 'Ir a la lista de espera', pathname: '/(tabs)/lista-espera' } },

  // Clientas
  { id: 'buscar-clienta', pregunta: voz('¿Cómo busco una clienta?', '¿Cómo busco un cliente?'), respuesta: 'En Clientes, escribe su nombre o su teléfono. Su ficha guarda historial, fotos y fórmulas de color.', claves: 'ficha historial telefono cliente buscar', accion: { texto: 'Ir a Clientes', pathname: '/(tabs)/clientes' } },
  { id: 'formula', pregunta: '¿Dónde guardo la fórmula de color?', respuesta: voz('En la ficha de la clienta o en la propia cita. La próxima vez la tienes a mano.', 'En la ficha del cliente o en la propia cita. La próxima vez la tienes a mano.'), claves: 'tinte producto oxidante receta color', accion: { texto: 'Ir a Clientes', pathname: '/(tabs)/clientes' } },
  { id: 'rgpd', pregunta: voz('¿Cómo borro o exporto los datos de una clienta?', '¿Cómo borro o exporto los datos de un cliente?'), respuesta: 'Desde su ficha puedes exportar sus datos o suprimirlos. Es lo que necesitas si te lo pide por protección de datos.', claves: 'rgpd lopd privacidad borrar exportar supresion', accion: { texto: 'Ir a Clientes', pathname: '/(tabs)/clientes' } },
  { id: 'recordatorios', pregunta: voz('¿Se avisa a las clientas de sus citas?', '¿Se avisa a los clientes de sus citas?'), respuesta: 'Sí, Mecha manda la confirmación y el recordatorio. La antelación se ajusta en Ajustes, en Notificaciones.', claves: 'whatsapp recordatorio mensaje aviso confirmacion sms', accion: ajustes('Ir a Notificaciones', 'notificaciones') },
  { id: 'campanas', pregunta: voz('¿Cómo escribo a muchas clientas a la vez?', '¿Cómo escribo a muchos clientes a la vez?'), respuesta: 'En Campañas eliges a quién, por ejemplo a quien lleva dos meses sin venir, y redactas el mensaje. Entra en el plan Estudio.', claves: 'masivo marketing promocion oferta recuperar', accion: { texto: 'Ir a Campañas', pathname: '/(tabs)/campanas' } },
  { id: 'resenas', pregunta: '¿Cómo consigo más reseñas?', respuesta: 'Mecha pide la reseña después de la cita y las ves en Reseñas. Entra en el plan Estudio.', claves: 'opiniones google valoraciones estrellas', accion: { texto: 'Ir a Reseñas', pathname: '/(tabs)/resenas' } },

  // Caja
  { id: 'cobrar', pregunta: '¿Cómo cobro una cita?', respuesta: 'Abre la cita y pulsa Cobrar, o hazlo desde Caja. Puedes añadir productos, aplicar un descuento y repartir el pago.', claves: 'pagar tarjeta efectivo bizum ticket caja venta', accion: { texto: 'Ir a Caja', pathname: '/(tabs)/caja' } },
  { id: 'arqueo', pregunta: '¿Cómo cierro la caja del día?', respuesta: 'En Caja, cuenta lo que hay y haz el arqueo. Mecha te dice lo que debería haber y si hay diferencia.', claves: 'arqueo cierre cuadrar descuadre efectivo', accion: { texto: 'Ir a Caja', pathname: '/(tabs)/caja' } },
  { id: 'bonos', pregunta: '¿Cómo funcionan los bonos y las tarjetas regalo?', respuesta: voz('Se venden desde Caja o desde la ficha de la clienta. Al cobrar un servicio incluido, el bono descuenta la sesión.', 'Se venden desde Caja o desde la ficha del cliente. Al cobrar un servicio incluido, el bono descuenta la sesión.'), claves: 'bono sesiones regalo tarjeta descuento', accion: { texto: 'Ir a Caja', pathname: '/(tabs)/caja' } },
  { id: 'senal', pregunta: '¿Cómo pido una señal al reservar?', respuesta: 'Conecta tu cuenta de pagos y activa la señal en Ajustes, en Pagos. Evita plantones y se descuenta del total. Entra en el plan Estudio.', claves: 'deposito fianza prepago stripe anticipo no show', accion: ajustes('Ir a Pagos', 'pagos') },
  { id: 'facturacion', pregunta: '¿Dónde pongo mis datos de facturación?', respuesta: 'En Ajustes, en Pagos: nombre fiscal, NIF y domicilio. Salen en cada ticket del libro de tickets encadenado.', claves: 'nif cif razon social fiscal factura iva ticket hacienda', accion: ajustes('Ir a Pagos', 'pagos') },

  // Equipo
  { id: 'invitar', pregunta: '¿Cómo doy acceso a mi equipo?', respuesta: 'En Equipo, pulsa invitar y pon su correo: elegirá su contraseña. Si compartís una tablet, usa un solo correo y que cada uno se identifique.', claves: 'empleado cuenta correo usuario contrasena entrar compartido tablet pin', accion: { texto: 'Ir a Equipo', pathname: '/(tabs)/equipo' } },
  { id: 'roles', pregunta: '¿Qué puede ver cada persona?', respuesta: voz('Profesional ve su agenda y sus clientas. Recepción lleva la agenda y los cobros. Dirección añade equipo, informes y ajustes. Propietario, todo.', 'Profesional ve su agenda y sus clientes. Recepción lleva la agenda y los cobros. Dirección añade equipo, informes y ajustes. Propietario, todo.'), claves: 'rol roles permisos acceso recepcion profesional direccion', accion: ajustes('Ir a Accesos y roles', 'accesos') },
  { id: 'pin', pregunta: '¿Cómo protejo la caja en una tablet compartida?', respuesta: 'En Ajustes, en Accesos y roles, activa el PIN. Quien entre como propietario o dirección tendrá que escribirlo.', claves: 'pin tablet compartida proteger seguridad', accion: ajustes('Ir a Accesos y roles', 'accesos') },
  { id: 'comisiones', pregunta: '¿Cómo configuro las comisiones?', respuesta: 'En Ajustes, en Comisiones, pones el porcentaje y cada cuánto se liquida. En Equipo ves lo que lleva cada persona.', claves: 'comision porcentaje sueldo nomina liquidar', accion: ajustes('Ir a Comisiones', 'comisiones') },
  { id: 'fichar', pregunta: '¿Cómo fichamos la entrada y la salida?', respuesta: 'Cada persona ficha en Mi jornada. Ahí ve sus horas y puede pedir ausencias.', claves: 'fichaje control horario jornada entrada salida ausencia', accion: { texto: 'Ir a Mi jornada', pathname: '/(tabs)/mi-jornada' } },

  // Números y stock
  { id: 'informes', pregunta: '¿Dónde veo cuánto he facturado?', respuesta: local('En Salón, en Números: facturación, quién rinde y qué se vende, por el periodo que elijas.'), claves: 'informes facturacion ventas estadisticas numeros ganancias', accion: { texto: 'Ir a Números', pathname: '/(tabs)/informes' } },
  { id: 'stock', pregunta: '¿Cómo llevo el stock?', respuesta: 'En Stock das de alta los productos y su mínimo. Las ventas y los consumos descuentan solos. Entra en el plan Estudio.', claves: 'inventario productos almacen pedido proveedor', accion: { texto: 'Ir a Stock', pathname: '/(tabs)/inventario' } },
  { id: 'presupuestos', pregunta: '¿Cómo hago un presupuesto?', respuesta: voz('En Presupuestos creas el documento y lo mandas a la clienta, que lo acepta desde un enlace. Entra en el plan Estudio.', 'En Presupuestos creas el documento y lo mandas al cliente, que lo acepta desde un enlace. Entra en el plan Estudio.'), claves: 'presupuesto novia boda', accion: { texto: 'Ir a Presupuestos', pathname: '/(tabs)/presupuestos' } },

  // Cuenta
  { id: 'planes', pregunta: '¿Qué incluye cada plan?', respuesta: 'Esencial trae agenda, fichas, portal, recordatorios, caja, informes y equipo. Estudio añade presupuestos, stock, reseñas, señales, campañas y lista de espera.', claves: 'plan precio esencial estudio suscripcion pagar cuota', accion: ajustes('Ver mi plan', 'cuenta') },
  { id: 'permanencia', pregunta: '¿Hay permanencia?', respuesta: 'No. Puedes cambiar de plan o darte de baja cuando quieras desde Ajustes, en Cuenta.', claves: 'baja cancelar suscripcion darse de baja', accion: ajustes('Ir a Cuenta', 'cuenta') },
  { id: 'chispa', pregunta: '¿Qué hace la IA por mí?', respuesta: 'Lee tus cartas y agendas al empezar. Con el complemento de recepcionistas contesta el WhatsApp y las llamadas y reserva citas.', claves: 'chispa inteligencia artificial recepcionista voz whatsapp telefono llamadas', accion: ajustes('Ver el complemento', 'cuenta') },
  { id: 'contrasena', pregunta: '¿Cómo cambio mi contraseña?', respuesta: 'En Ajustes, en Cuenta. Si no puedes entrar, usa «He olvidado mi contraseña» en la pantalla de acceso.', claves: 'clave password olvidada entrar acceso', accion: ajustes('Ir a Cuenta', 'cuenta') },
];

// Lo que se ve antes de buscar: lo que mas se pregunta en la primera semana.
export const MAS_PREGUNTADAS = ['enlace', 'nueva-cita', 'importar', 'invitar', 'cobrar', 'horario-salon'];
