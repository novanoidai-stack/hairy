// Mapa de Ajustes: que grupos hay, que secciones tiene cada uno y que ajustes vive en cada seccion.
//
// Es la fuente unica de dos cosas que antes iban por separado y se desincronizaban: lo que se LEE
// en la fila (etiqueta y ayuda) y lo que ENCUENTRA el buscador (sinonimos). Un ajuste nuevo se
// declara aqui y aparece en los dos sitios.
//
// Los id de seccion son tambien los valores de `?tab=`: los enlaces de otras pantallas y del
// recorrido de la demo apuntan a ellos, asi que no se renombran.
//
// La marca `pendiente`: el control existe y guarda, pero nadie lo lee todavia. La fila lo dice en voz alta
// para no prometer lo que no hace. Al cablear el ajuste, se borra la marca y la frase desaparece.
// Detalle en docs/fase-b/inventario-ajustes.md.

import type { FuncionPlan } from '../planes';
import { voz } from '../negocio/voz';
import { enUso, type Modulo } from '../negocio/perfil';
import { clubEncendido } from '../club/encendido';
import { local } from '../negocio/local';

export type GrupoId = 'salon' | 'agenda_servicios' | 'reservas_pagos' | 'mensajes' | 'equipo_accesos' | 'tu_cuenta';

export interface Grupo {
  id: GrupoId;
  titulo: string;
  sinonimos?: string[];
}

export interface Seccion {
  id: string;
  grupo: GrupoId;
  titulo: string;
  /** Que hay dentro, en una linea: «Puestos» o «Directorio» solos no le dicen nada a nadie. */
  que: string;
  sinonimos?: string[];
  // Funcion de plan que hace falta. El servidor la exige igual: aqui solo se dice antes de fallar.
  plan?: FuncionPlan;
  // Solo para el negocio que usa ese modulo (una barberia no ve presupuestos). Ver lib/negocio.
  modulo?: Modulo;
  // Con club de fichas esto lo hace el club, que tiene su pantalla: dos sistemas a la vez confunden.
  sinClub?: boolean;
}

export interface Ajuste {
  id: string;
  seccion: string;
  etiqueta: string;
  ayuda?: string;
  sinonimos?: string[];
  pendiente?: boolean;
  modulo?: Modulo;
}

export const GRUPOS: Grupo[] = [
  { id: 'salon', titulo: local('Tu salón'), sinonimos: ['negocio', 'local', 'peluqueria', 'barberia'] },
  { id: 'agenda_servicios', titulo: 'Agenda y servicios', sinonimos: ['calendario', 'catalogo', 'citas'] },
  { id: 'reservas_pagos', titulo: 'Reservas y pagos', sinonimos: ['reservar', 'cobrar', 'dinero', 'online'] },
  { id: 'mensajes', titulo: 'Mensajes', sinonimos: ['whatsapp', 'comunicacion', 'notificaciones'] },
  { id: 'equipo_accesos', titulo: 'Equipo y accesos', sinonimos: ['empleados', 'trabajadores', 'personal', 'plantilla'] },
  { id: 'tu_cuenta', titulo: 'Tu cuenta', sinonimos: ['perfil', 'usuario', 'suscripcion'] },
];

export const SECCIONES: Seccion[] = [
  { id: 'general', grupo: 'salon', titulo: local('Datos del salón'), que: local('Nombre, logo, color, tipo de negocio y qué usa tu salón'), sinonimos: ['datos', 'identidad', 'marca', 'negocio'] },
  { id: 'horarios', grupo: 'salon', titulo: 'Horario y festivos', que: 'Cuándo abres y qué días cierras', sinonimos: ['horas', 'apertura', 'calendario laboral'] },
  { id: 'recursos', grupo: 'salon', titulo: 'Puestos', que: 'Lavacabezas, cabinas o sillones que se comparten', sinonimos: ['lavacabezas', 'pila', 'cabina', 'sillon', 'tocador', 'aparatologia', 'laser', 'capacidad', 'cuello de botella', 'sitio', 'recursos'] },

  { id: 'servicios', grupo: 'agenda_servicios', titulo: 'Servicios', que: 'Lo que ofreces, cuánto cuesta y cuánto dura', sinonimos: ['catalogo', 'tarifa', 'lista de precios', 'carta', 'precios', 'duraciones', 'categorias'] },
  { id: 'agenda', grupo: 'agenda_servicios', titulo: 'Agenda', que: 'Cómo se ve y qué reglas sigue', sinonimos: ['calendario', 'reglas', 'citas'] },
  { id: 'plantillas', grupo: 'agenda_servicios', titulo: 'Plantillas', que: 'Textos y fichas que se rellenan solos', sinonimos: ['textos', 'predefinido', 'ficha'] },
  { id: 'presupuestos', grupo: 'agenda_servicios', titulo: 'Presupuestos', que: 'Conceptos y precios para bodas y eventos', sinonimos: ['cotizacion', 'novias', 'eventos'], plan: 'presupuestos', modulo: 'presupuestos' },
  { id: 'migracion_magica', grupo: 'agenda_servicios', titulo: 'Traer tus datos', que: 'Pásate desde otro programa, un Excel o una foto', sinonimos: ['migrar', 'migracion', 'importar', 'csv', 'excel', 'foto', 'booksy', 'fresha', 'traspaso', 'otro programa', 'cambiar de programa'] },
  { id: 'asistente', grupo: 'agenda_servicios', titulo: 'Asistente', que: 'Qué puede hacer Chispa por ti', sinonimos: ['chispa', 'ia', 'inteligencia artificial', 'bot', 'voz', 'dictar'] },

  { id: 'reserva', grupo: 'reservas_pagos', titulo: 'Portal de reservas', que: voz('La página donde tus clientas piden cita', 'La página donde tus clientes piden cita'), sinonimos: ['reserva online', 'pagina de reservas', 'web de reservas', 'citas online', 'booking'] },
  { id: 'tienda', grupo: 'reservas_pagos', titulo: 'Tienda', que: 'Lo que vendes, para verlo y apartarlo desde tu web', sinonimos: ['tienda online', 'vender productos', 'productos en la web', 'cartas', 'escaparate', 'apartados'], plan: 'inventario' },
  { id: 'directorio', grupo: 'reservas_pagos', titulo: 'Directorio', que: local('Que te encuentren en el buscador de salones'), sinonimos: ['buscador de salones', 'salir en mecha', 'marketplace', 'ficha publica'] },
  { id: 'politicas', grupo: 'reservas_pagos', titulo: 'Señal y fianza', que: 'Pedir un pago al reservar para evitar plantones', sinonimos: ['deposito', 'anticipo', 'prepago', 'adelanto', 'garantia', 'no show', 'plantones', 'cobrar senal', 'cobrar reserva'], plan: 'senales' },
  { id: 'pagos', grupo: 'reservas_pagos', titulo: 'Cobros online', que: 'Cobrar con tarjeta por internet', sinonimos: ['pasarela', 'tarjeta', 'banco', 'cuenta bancaria', 'tpv'] },
  { id: 'fiscal', grupo: 'reservas_pagos', titulo: 'Tickets y facturas', que: 'Tus datos fiscales y cómo salen los tickets', sinonimos: ['fiscalidad', 'hacienda', 'impuestos', 'asesor', 'gestoria', 'emisor', 'verifactu', 'ticketbai'] },

  { id: 'notificaciones', grupo: 'mensajes', titulo: voz('Avisos a clientas', 'Avisos a clientes'), que: 'Confirmaciones, recordatorios y retrasos por WhatsApp', sinonimos: ['mensajes automaticos', 'whatsapp', 'avisos', 'notificaciones', 'sms'] },
  { id: 'lista_espera', grupo: 'mensajes', titulo: 'Lista de espera', que: 'A quién avisar cuando se libra un hueco', sinonimos: ['hueco libre', 'cancelacion', 'avisar hueco', 'cola'], plan: 'lista_espera' },
  { id: 'resenas', grupo: 'mensajes', titulo: 'Reseñas', que: 'Pedir opinión después de cada visita', sinonimos: ['opiniones', 'valoraciones', 'estrellas', 'google'], plan: 'resenas' },
  { id: 'recompensas', grupo: 'mensajes', titulo: 'Fidelización', que: 'Puntos y premios para que vuelvan', sinonimos: ['puntos', 'premios', 'tarjeta de puntos', 'niveles', 'logros', 'recompensas'], sinClub: true },

  { id: 'accesos', grupo: 'equipo_accesos', titulo: 'Accesos y roles', que: 'Quién entra en el programa y qué puede ver', sinonimos: ['permisos', 'invitar', 'cuentas', 'usuarios', 'staff', 'contrasena de empleado'] },
  { id: 'comisiones', grupo: 'equipo_accesos', titulo: 'Comisiones', que: 'Qué porcentaje se lleva cada persona', sinonimos: ['porcentaje', 'nomina', 'reparto', 'liquidacion', 'sueldo'] },
  { id: 'jornada', grupo: 'equipo_accesos', titulo: 'Jornada y fichajes', que: 'Control de horas y qué ve cada profesional', sinonimos: ['fichar', 'control horario', 'registro de jornada', 'horas trabajadas', 'mi jornada'] },

  { id: 'cuenta', grupo: 'tu_cuenta', titulo: 'Tus datos', que: 'Tu nombre, tu correo y tu contraseña', sinonimos: ['perfil', 'mi cuenta', 'nombre'] },
  { id: 'plan', grupo: 'tu_cuenta', titulo: 'Plan', que: 'Qué tienes contratado y cuánto pagas', sinonimos: ['suscripcion', 'facturacion', 'precio de mecha', 'pagar mecha', 'cambiar de plan', 'cuota', 'recepcionista'] },
  { id: 'referidos', grupo: 'tu_cuenta', titulo: 'Invita y gana', que: local('Trae a otro salón y paga menos'), sinonimos: ['referidos', 'codigo', 'amigos', 'recomendar', 'descuento en mecha'] },
  { id: 'privacidad', grupo: 'tu_cuenta', titulo: 'Datos y privacidad', que: local('Exportar o borrar los datos del salón'), sinonimos: ['rgpd', 'proteccion de datos', 'exportar', 'descargar datos', 'borrar', 'baja', 'derecho al olvido'] },
  { id: 'soporte', grupo: 'tu_cuenta', titulo: 'Ayuda', que: 'Hablar con nosotros y resolver dudas', sinonimos: ['soporte', 'contacto', 'incidencia', 'problema', 'telefono de mecha', 'hablar con alguien'] },
];

export const AJUSTES: Ajuste[] = [
  // --- Tu salon: datos
  { id: 'nombre', seccion: 'general', etiqueta: local('Nombre del salón'), ayuda: voz('Sale en tu portal y en lo que reciben tus clientas.', 'Sale en tu portal y en lo que reciben tus clientes.'), sinonimos: ['como se llama', 'rotulo', 'nombre comercial', 'renombrar'] },
  { id: 'direccion', seccion: 'general', etiqueta: 'Dirección', ayuda: 'Sale en tu portal y en el directorio.', sinonimos: ['calle', 'ubicacion', 'donde esta'] },
  { id: 'telefono', seccion: 'general', etiqueta: 'Teléfono', ayuda: voz('Las clientas lo ven en tu portal.', 'Los clientes lo ven en tu portal.'), sinonimos: ['movil', 'numero', 'llamar'] },
  { id: 'email', seccion: 'general', etiqueta: local('Correo del salón'), ayuda: 'Aquí llegan las respuestas a tus presupuestos.', sinonimos: ['email', 'mail'] },
  { id: 'web', seccion: 'general', etiqueta: 'Web o redes', ayuda: 'Se enlaza desde tu portal.', sinonimos: ['instagram', 'pagina web', 'facebook', 'tiktok'] },
  { id: 'timezone', seccion: 'general', etiqueta: 'Zona horaria', ayuda: 'Manda en las horas del portal, los avisos, los tickets y los fichajes.', sinonimos: ['canarias', 'hora', 'huso', 'pais'] },
  { id: 'logo', seccion: 'general', etiqueta: 'Logo', ayuda: 'Sale en tu portal, en los pagos y en los presupuestos.', sinonimos: ['imagen de marca', 'icono', 'escudo'] },
  { id: 'color_acento', seccion: 'general', etiqueta: 'Color de tu marca', ayuda: 'Tiñe los botones de tu portal y tus presupuestos.', sinonimos: ['color', 'colores', 'personalizar portal'] },
  { id: 'marcaEnPrograma', seccion: 'general', etiqueta: 'Tu marca en el programa', ayuda: 'El programa usa tu color y tu logo en vez de los de Mecha.', sinonimos: ['personalizar', 'marca blanca', 'colores del programa', 'tema', 'logo en la barra', 'mi color'] },
  { id: 'tipoSalon', seccion: 'general', etiqueta: 'Tipo de negocio', ayuda: 'Ajusta las palabras y lo que se enseña. Una barbería no ve color, reposos ni presupuestos.', sinonimos: ['barberia', 'peluqueria', 'estetica', 'unas', 'modo barberia', 'version sencilla', 'simplificar', 'quitar cosas'] },
  { id: 'tratamiento', seccion: 'general', etiqueta: 'Cómo llamas a quien atiendes', ayuda: 'Cambia los textos de toda la aplicación.', sinonimos: ['clientas', 'clientes', 'masculino', 'femenino', 'genero', 'hombres', 'mujeres'] },
  { id: 'modulo_color', seccion: 'general', etiqueta: 'Color y fórmulas', ayuda: 'La ficha de color, la fórmula de cada cita y sus plantillas.', sinonimos: ['tinte', 'formula', 'mechas', 'ficha tecnica', 'quitar color'] },
  { id: 'modulo_fases', seccion: 'general', etiqueta: 'Reposos', ayuda: 'Servicios con un tiempo de espera en medio, para dar otra cita mientras tanto.', sinonimos: ['fases', 'tiempo de exposicion', 'reposo', 'quitar reposos'] },
  { id: 'modulo_presupuestos', seccion: 'general', etiqueta: 'Presupuestos', ayuda: 'Para bodas y eventos, con su página para aceptarlos y pagarlos.', sinonimos: ['bodas', 'eventos', 'cotizacion', 'quitar presupuestos'] },
  { id: 'modulo_domicilio', seccion: 'general', etiqueta: 'Citas a domicilio', ayuda: 'Citas en casa de la persona, con su dirección. El trayecto también ocupa la agenda.', sinonimos: ['domicilio', 'a casa', 'en casa', 'desplazamiento', 'trayecto', 'servicio a domicilio', 'movil'] },
  { id: 'domicilioEnPortal', seccion: 'general', etiqueta: 'Reservar a domicilio por internet', ayuda: local('Tu página de reservas pregunta si es en el salón o a domicilio, y pide la dirección.'), sinonimos: ['domicilio online', 'reserva a domicilio', 'portal a domicilio', 'a casa'], modulo: 'domicilio' },
  { id: 'domicilioIdaMin', seccion: 'general', etiqueta: 'Trayecto de ida', ayuda: 'Lo que tardas en llegar. Ocupa tu agenda antes de la cita.', sinonimos: ['desplazamiento', 'viaje', 'llegar', 'tiempo de viaje'], modulo: 'domicilio' },
  { id: 'domicilioVueltaMin', seccion: 'general', etiqueta: 'Trayecto de vuelta', ayuda: 'Lo que tardas en volver. Ocupa tu agenda después de la cita.', sinonimos: ['desplazamiento', 'viaje', 'volver', 'regreso'], modulo: 'domicilio' },
  { id: 'domicilioTarifa', seccion: 'general', etiqueta: 'Precio del desplazamiento', ayuda: 'Se suma a cada cita a domicilio y sale sola al cobrar. 0 si no cobras.', sinonimos: ['suplemento', 'plus', 'coste de desplazamiento', 'gastos de viaje', 'tarifa'], modulo: 'domicilio' },
  { id: 'domicilioCodigosPostales', seccion: 'general', etiqueta: 'Dónde vas', ayuda: 'Códigos postales separados por comas. Vacío: a cualquier sitio.', sinonimos: ['zona', 'codigo postal', 'cp', 'radio', 'distancia', 'barrios'], modulo: 'domicilio' },
  { id: 'domicilioZonas', seccion: 'general', etiqueta: 'Zonas con otro precio', ayuda: 'Códigos postales con su propio precio y su propio trayecto. El resto, con lo de arriba.', sinonimos: ['zonas', 'precio por zona', 'barrios', 'codigo postal', 'lejos', 'cerca', 'kilometros', 'distancia', 'suplemento por zona'], modulo: 'domicilio' },
  { id: 'domicilioEquipo', seccion: 'general', etiqueta: 'Dónde trabaja cada uno', ayuda: local('En el salón, a domicilio o en los dos. Quien solo va a casas no sale para el salón.'), sinonimos: ['equipo a domicilio', 'quien sale', 'quien va', 'profesionales a domicilio', 'solo a domicilio', 'solo en el local', 'hibrido'], modulo: 'domicilio' },
  { id: 'domicilioSinServicios', seccion: 'general', etiqueta: 'Qué se hace a domicilio', ayuda: 'Quita lo que no se puede hacer en una casa. Lo que añadas al catálogo sale marcado.', sinonimos: ['servicios a domicilio', 'que se hace en casa', 'mechas a domicilio', 'tinte a domicilio'], modulo: 'domicilio' },

  // --- Tu salon: horario
  { id: 'horario', seccion: 'horarios', etiqueta: 'Horario de apertura', ayuda: 'Cuándo abre el local. El de cada persona se pone en su ficha, en Equipo.', sinonimos: ['abrir', 'cerrar', 'dias', 'turnos', 'cierre de mediodia', 'comer', 'siesta', 'horas de apertura', 'sabado'] },
  { id: 'cierres', seccion: 'horarios', etiqueta: 'Festivos y cierres', ayuda: 'Días enteros sin abrir. El portal no ofrece huecos.', sinonimos: ['vacaciones', 'festivo', 'puente', 'navidad', 'agosto', 'dia cerrado', 'cerrar un dia'] },

  // --- Agenda
  { id: 'defaultView', seccion: 'agenda', etiqueta: 'Vista al abrir', ayuda: 'Lo primero que ves al entrar en la agenda.', sinonimos: ['dia', 'semana', 'mes', 'vista por defecto'] },
  { id: 'startOfWeek', seccion: 'agenda', etiqueta: 'La semana empieza en', ayuda: 'Primer día de la vista semanal y de los informes.', sinonimos: ['lunes', 'domingo', 'inicio de semana'] },
  { id: 'showOutsideHours', seccion: 'agenda', etiqueta: 'Ver horas de cierre', ayuda: 'Enseña toda la jornada, para dar una cita fuera de horario.', sinonimos: ['fuera de horario', 'no laborables', '24 horas'] },
  { id: 'compactEmpty', seccion: 'agenda', etiqueta: 'Compactar horas vacías', ayuda: 'En la semana, encoge las franjas sin citas.', sinonimos: ['densidad', 'huecos vacios'] },
  { id: 'completarManual', seccion: 'agenda', etiqueta: 'Terminar las citas a mano', ayuda: 'Apagado, la cita se da por terminada sola cuando acaba su hora.', sinonimos: ['completar', 'cerrar cita', 'finalizar', 'marcar completada', 'autocompletar'] },
  { id: 'solapamiento', seccion: 'agenda', etiqueta: 'Dos citas a la vez', ayuda: 'Cuándo una cita puede montarse sobre otra. «Nunca» tampoco deja usar los reposos.', sinonimos: ['solape', 'solapar', 'pisar', 'doble cita', 'simultaneas'] },
  { id: 'aprovecharReposo', seccion: 'agenda', etiqueta: 'Dar citas durante el reposo', ayuda: voz('Mientras un tinte reposa, el portal ofrece ese hueco a otra clienta.', 'Mientras un tinte reposa, el portal ofrece ese hueco a otro cliente.'), sinonimos: ['tiempos muertos', 'tinte', 'color', 'hueco en el reposo', 'exposicion'], modulo: 'fases' },
  { id: 'reposoMargen', seccion: 'agenda', etiqueta: 'Margen en el reposo', ayuda: 'Lo que reserva el portal en un reposo acaba estos minutos antes de que termine.', sinonimos: ['colchon', 'seguridad', 'tiempo extra', 'tiempos muertos'], modulo: 'fases' },
  { id: 'alertaReposo', seccion: 'agenda', etiqueta: 'Avisar de muchos reposos a la vez', ayuda: voz('Avisa si una persona tiene demasiadas clientas reposando.', 'Avisa si una persona tiene demasiados clientes reposando.'), sinonimos: ['cuello de botella', 'simultaneos'], modulo: 'fases' },
  { id: 'noShowGrace', seccion: 'agenda', etiqueta: 'Preguntar si no vino a los', ayuda: 'Pasados estos minutos sin que llegue, te preguntamos si no vino.', sinonimos: ['no show', 'no presentada', 'planton', 'falta', 'no se presenta'] },
  { id: 'retrasoGrace', seccion: 'agenda', etiqueta: 'La cita va tarde a los', ayuda: 'Pasados estos minutos, la cita se ve como que va tarde y puedes recolocar el día.', sinonimos: ['llega tarde', 'retraso', 'cortesia', 'gracia'] },
  { id: 'contadorRetraso', seccion: 'agenda', etiqueta: 'Contador en la cita', ayuda: voz('Enseña los minutos de retraso si la clienta no ha llegado.', 'Enseña los minutos de retraso si el cliente no ha llegado.'), sinonimos: ['tarde', 'cronometro'] },
  { id: 'recolocarRetraso', seccion: 'agenda', etiqueta: 'Recolocar por retraso', ayuda: 'Añade «Marcar retraso» a la cita: propone cómo reordenar el resto del día.', sinonimos: ['llega tarde', 'reorganizar', 'mover citas', 'retraso'] },
  { id: 'agendaUmbralHuecoMin', seccion: 'agenda', etiqueta: 'Hueco que merece la pena', ayuda: 'El organizador solo propone mover una cita si gana estos minutos.', sinonimos: ['organizador', 'compactar', 'optimizar', 'huecos muertos'] },
  { id: 'agendaMargenReaccionMin', seccion: 'agenda', etiqueta: 'Tiempo para contestar', ayuda: voz('La clienta tiene que recibir la propuesta con este margen sobre la hora nueva.', 'El cliente tiene que recibir la propuesta con este margen sobre la hora nueva.'), sinonimos: ['organizador', 'adelantar cita', 'avisar con tiempo'] },
  { id: 'agendaMaxAdelantoMin', seccion: 'agenda', etiqueta: 'Adelanto máximo', ayuda: 'Lo más que el organizador puede mover una cita en el mismo día.', sinonimos: ['organizador', 'adelantar cita', 'limite'] },

  // --- Servicios
  { id: 'servicios_catalogo', seccion: 'servicios', etiqueta: 'Catálogo', ayuda: 'Lo que ofreces, con su tiempo y su precio.', sinonimos: ['nuevo servicio', 'crear servicio', 'precio', 'duracion', 'corte', 'tinte', 'mechas', 'barba'] },
  { id: 'categorias', seccion: 'servicios', etiqueta: 'Categorías', ayuda: 'Agrupan el catálogo en la agenda y en el portal.', sinonimos: ['familias', 'grupos de servicios', 'ordenar servicios'] },
  { id: 'overrides', seccion: 'servicios', etiqueta: 'Precio y tiempo por persona', ayuda: 'Elige a alguien en la lista y ajusta lo suyo sin tocar el catálogo.', sinonimos: ['profesional', 'senior', 'junior', 'no lo hace', 'mas rapido', 'mas caro', 'por empleado'] },
  { id: 'extras', seccion: 'servicios', etiqueta: 'Extras', ayuda: 'Se añaden a un servicio. Suman precio, no tiempo.', sinonimos: ['addons', 'complementos', 'suplemento', 'tratamiento'] },
  { id: 'variantes', seccion: 'servicios', etiqueta: 'Variantes', ayuda: 'Tipos de un servicio con su precio y su tiempo.', sinonimos: ['melena corta', 'melena larga', 'tamanos', 'subtipos'], pendiente: true },
  { id: 'precios_categoria', seccion: 'servicios', etiqueta: 'Precio por categoría profesional', ayuda: 'Un precio distinto para oficial, senior o dirección.', sinonimos: ['oficial', 'auxiliar', 'estilista', 'nivel'], pendiente: true },
  { id: 'tecnificar', seccion: 'servicios', etiqueta: 'Completar tiempos de reposo', ayuda: 'Propone las fases de cada servicio para que puedas dar citas en los reposos.', sinonimos: ['tecnificar', 'fases', 'quimica', 'tiempos de exposicion'], modulo: 'fases' },

  // --- Plantillas
  { id: 'catalogoAlergias', seccion: 'plantillas', etiqueta: 'Alergias frecuentes', ayuda: 'Acceso rápido al apuntar una alergia en la ficha.', sinonimos: ['alergia', 'amoniaco', 'ppd', 'sensibilidad'] },
  { id: 'plantillasNota', seccion: 'plantillas', etiqueta: 'Notas guardadas', ayuda: voz('Textos que se repiten en la ficha de una clienta.', 'Textos que se repiten en la ficha de un cliente.'), sinonimos: ['notas', 'historial', 'observaciones'] },
  { id: 'plantillasFormula', seccion: 'plantillas', etiqueta: 'Fórmulas guardadas', ayuda: 'Mezclas de color para reutilizar en la ficha técnica.', sinonimos: ['formula', 'color', 'tinte', 'oxidante', 'receta', 'igora'], pendiente: true, modulo: 'color' },
  { id: 'merma_pct', seccion: 'plantillas', etiqueta: 'Merma de color', ayuda: 'Lo que se pierde al mezclar: se suma al descontar la fórmula del stock.', sinonimos: ['stock', 'gramos', 'desperdicio', 'consumo', 'inventario'], modulo: 'color' },

  // --- Presupuestos
  { id: 'presupuesto_conceptos', seccion: 'presupuestos', etiqueta: 'Conceptos guardados', ayuda: 'Líneas que se repiten al hacer un presupuesto.', sinonimos: ['partidas', 'lineas'] },
  { id: 'presupuesto_reply_to', seccion: 'presupuestos', etiqueta: 'Las respuestas llegan a', ayuda: voz('A qué correo escribe la clienta al contestar un presupuesto.', 'A qué correo escribe el cliente al contestar un presupuesto.'), sinonimos: ['responder', 'correo', 'reply'] },

  // --- Asistente
  { id: 'asistenteAgendaActivo', seccion: 'asistente', etiqueta: 'Asistente', ayuda: 'Te ayuda a buscar huecos, mover citas y contestar en la agenda.', sinonimos: ['chispa', 'activar ia', 'apagar ia', 'bot', 'encender'] },
  { id: 'briefingProactivoActivo', seccion: 'asistente', etiqueta: 'Resumen al abrir', ayuda: 'Te cuenta cómo viene el día nada más entrar.', sinonimos: ['briefing', 'buenos dias', 'resumen del dia'] },
  { id: 'asistenteProfesionalEscribe', seccion: 'asistente', etiqueta: 'Que el equipo le pida cambios', ayuda: 'Apagado, tu equipo solo le puede preguntar. Encendido, también mover su agenda.', sinonimos: ['profesional escribe', 'permisos', 'mover citas'] },
  { id: 'palabra_activacion', seccion: 'asistente', etiqueta: 'Activar con la voz', ayuda: 'Este dispositivo escucha «Hola Mecha» para empezar sin tocar nada.', sinonimos: ['hola mecha', 'hola chispa', 'microfono', 'manos libres', 'dictar'] },

  // --- Portal
  { id: 'portal_activo', seccion: 'reserva', etiqueta: 'Reservas online', ayuda: 'Apagado, tu enlace dice que no hay reservas y nadie puede pedir cita.', sinonimos: ['activar portal', 'apagar portal', 'cerrar reservas', 'pausar reservas'] },
  { id: 'slug', seccion: 'reserva', etiqueta: 'Tu enlace', ayuda: voz('Lo que compartes con tus clientas. Tiene su código QR.', 'Lo que compartes con tus clientes. Tiene su código QR.'), sinonimos: ['url', 'link', 'qr', 'codigo qr', 'direccion web', 'compartir', 'cartel', 'instagram'] },
  { id: 'slotInterval', seccion: 'reserva', etiqueta: 'Ofrecer horas cada', ayuda: 'Cada cuántos minutos enseña horas el portal.', sinonimos: ['franjas', 'huecos', 'slots', 'cada cuanto', 'intervalo', 'minutos', 'horas en punto'] },
  { id: 'antelacionGlobal', seccion: 'reserva', etiqueta: 'Antelación mínima', ayuda: 'Nadie reserva online con menos tiempo que este.', sinonimos: ['ultima hora', 'con tiempo', 'minimo para reservar', 'cuanto antes'] },
  { id: 'antelacionMax', seccion: 'reserva', etiqueta: 'Reservar hasta', ayuda: 'Cuántos días por delante enseña el portal.', sinonimos: ['futuro', 'maximo', 'dias vista', 'con cuanta antelacion', 'hasta cuando'] },
  { id: 'permitirMismoDia', seccion: 'reserva', etiqueta: 'Reservar para hoy', ayuda: 'Apagado, el portal empieza a ofrecer huecos desde mañana.', sinonimos: ['mismo dia', 'hoy', 'ultima hora'] },
  { id: 'confirmacionModo', seccion: 'reserva', etiqueta: 'Las reservas entran', ayuda: 'Confirmadas al momento, o pendientes de que las revises.', sinonimos: ['aceptar citas', 'confirmar', 'aprobar reservas', 'revisar', 'manual', 'automatica'] },
  { id: 'confirmacionTimeout', seccion: 'reserva', etiqueta: 'Avisarte de reservas sin confirmar', ayuda: 'Avisarte si una reserva lleva más de este tiempo sin confirmar. Con 0, no avisa.', sinonimos: ['pendientes', 'sin revisar', 'reservas esperando', 'aviso interno'] },
  { id: 'cancelacion_horas', seccion: 'reserva', etiqueta: 'Plazo para cancelar', ayuda: voz('Por debajo, la clienta puede cancelar, pero se le avisa de tu política.', 'Por debajo, el cliente puede cancelar, pero se le avisa de tu política.'), sinonimos: ['cancelacion', 'cancelar cita', 'politica', 'anular', 'penalizacion', 'con cuanto tiempo'] },
  { id: 'mostrar_precios', seccion: 'reserva', etiqueta: 'Precios en el portal', ayuda: voz('Cuándo ve la clienta lo que cuesta.', 'Cuándo ve el cliente lo que cuesta.'), sinonimos: ['ocultar precios', 'esconder precio', 'ver precios'] },
  { id: 'idioma', seccion: 'reserva', etiqueta: 'Idioma del portal', ayuda: voz('En qué idioma lo ven tus clientas.', 'En qué idioma lo ven tus clientes.'), sinonimos: ['ingles', 'espanol', 'traducir', 'lengua'] },
  { id: 'fondo_portal_url', seccion: 'reserva', etiqueta: 'Foto de fondo', ayuda: 'La imagen grande de tu portal.', sinonimos: ['portada', 'imagen', 'banner', 'cabecera'] },
  { id: 'analytics', seccion: 'reserva', etiqueta: 'Google Analytics', ayuda: voz('Mide las visitas a tu portal, solo si la clienta lo acepta.', 'Mide las visitas a tu portal, solo si el cliente lo acepta.'), sinonimos: ['estadisticas', 'visitas', 'ga4', 'medicion', 'g-'] },

  // --- Tienda
  { id: 'tienda_abierta', seccion: 'tienda', etiqueta: 'Tienda abierta', ayuda: 'La gente ve lo que pongas a la venta, lo aparta y lo paga al recogerlo.', sinonimos: ['abrir la tienda', 'cerrar la tienda', 'vender por internet', 'activar tienda'] },
  { id: 'tienda_enlace', seccion: 'tienda', etiqueta: 'El enlace de tu tienda', ayuda: 'Para mandarlo, ponerlo en tus redes o imprimir su código QR.', sinonimos: ['compartir tienda', 'qr de la tienda', 'direccion de la tienda'] },
  { id: 'tienda_nombre', seccion: 'tienda', etiqueta: 'Cómo se llama', ayuda: 'Es el título de la página y como sale en el menú.', sinonimos: ['nombre de la tienda', 'cartas', 'productos'] },
  { id: 'tienda_nota', seccion: 'tienda', etiqueta: 'Nota para quien la visita', ayuda: 'Sale arriba, antes de los productos.', sinonimos: ['texto de la tienda', 'novedades', 'aviso'] },
  { id: 'tienda_dias', seccion: 'tienda', etiqueta: 'Lo apartado se guarda', ayuda: 'Hasta que cierres ese día. Solo cuentan los días que abres.', sinonimos: ['cuanto se guarda', 'caduca', 'dias de reserva', 'recoger'] },
  { id: 'tienda_por_persona', seccion: 'tienda', etiqueta: 'Unidades por persona', ayuda: 'Cuántas puede tener apartadas a la vez.', sinonimos: ['limite por persona', 'maximo', 'cuantas cosas'] },

  // --- Directorio
  { id: 'directorio_visible', seccion: 'directorio', etiqueta: 'Salir en el directorio', ayuda: 'Apagado, no sales en el buscador. Tu enlace sigue funcionando.', sinonimos: ['aparecer', 'publicar', 'listado', 'visible', 'mecha salones'] },
  { id: 'descripcion', seccion: 'directorio', etiqueta: 'Descripción', ayuda: 'Un par de frases. Solo se ven en tu ficha del directorio.', sinonimos: ['sobre nosotros', 'presentacion', 'texto'] },
  { id: 'ciudad', seccion: 'directorio', etiqueta: 'Ciudad', ayuda: 'Sin ella no te encuentran buscando por zona.', sinonimos: ['provincia', 'codigo postal', 'zona', 'localidad'] },
  { id: 'coordenadas', seccion: 'directorio', etiqueta: 'Ubicación en el mapa', ayuda: voz('Te ordena por cercanía cuando la clienta busca cerca de ella.', 'Te ordena por cercanía cuando el cliente busca cerca de él.'), sinonimos: ['mapa', 'latitud', 'longitud', 'gps', 'google maps'] },
  { id: 'fotos', seccion: 'directorio', etiqueta: 'Fotos del local', ayuda: 'La principal es la que sale en los resultados.', sinonimos: ['imagenes', 'galeria', 'subir fotos'] },

  // --- Senal
  { id: 'prepago_servicio', seccion: 'politicas', etiqueta: 'Señal por servicio', ayuda: 'Se pide en cada servicio, dentro de Servicios.', sinonimos: ['quiero cobrar senal', 'pedir senal', 'cobrar por adelantado', 'pago por adelantado', 'prepago', 'reserva con pago'] },
  { id: 'depositoDinamicoActivo', seccion: 'politicas', etiqueta: voz('Señal según la clienta', 'Señal según el cliente'), ayuda: 'Quien cumple paga menos y quien falla, más.', sinonimos: ['riesgo', 'plantones', 'no shows', 'clientas que fallan', 'deposito dinamico', 'cobrar senal'] },
  { id: 'depositoModoClasificacion', seccion: 'politicas', etiqueta: voz('Quién decide el tipo de clienta', 'Quién decide el tipo de cliente'), ayuda: 'El historial, tú en cada ficha, o el historial y tú lo corriges.', sinonimos: ['perfil de riesgo', 'clasificar', 'manual'] },
  { id: 'depositoUmbralFiableCompletadas', seccion: 'politicas', etiqueta: 'Sin señal a partir de', ayuda: 'Citas terminadas sin fallar para dejar de pedirle señal.', sinonimos: ['fiable', 'clienta de confianza', 'exenta'] },
  { id: 'depositoVipExento', seccion: 'politicas', etiqueta: 'Las VIP no pagan señal', ayuda: 'Más de 10 citas o más de 500 € gastados, aunque haya fallado alguna vez.', sinonimos: ['vip', 'mejores clientas', 'exenta'] },
  { id: 'depositoFactorRiesgo', seccion: 'politicas', etiqueta: 'Si ha fallado, la señal se multiplica por', ayuda: 'Nunca pasa del precio del servicio.', sinonimos: ['multiplicador', 'doble', 'factor'] },
  { id: 'depositoUmbralAltoNoShows', seccion: 'politicas', etiqueta: 'Todo por adelantado a partir de', ayuda: 'Fallos con los que se le pide el 100 %.', sinonimos: ['prepago total', 'pagar todo', 'no shows'] },
  { id: 'depositoStaffExigir', seccion: 'politicas', etiqueta: 'También en el mostrador', ayuda: voz('Al dar cita a una clienta de riesgo, se propone pedirle la señal.', 'Al dar cita a un cliente de riesgo, se propone pedirle la señal.'), sinonimos: ['recepcion', 'telefono', 'cita manual'] },
  { id: 'depositoModoFianza', seccion: 'politicas', etiqueta: 'Cómo se toma', ayuda: 'Cobrar carga al momento. Retener bloquea el importe y solo se cobra si no viene.', sinonimos: ['fianza', 'retencion', 'hold', 'autorizacion', 'bloquear tarjeta', 'preautorizacion'] },
  { id: 'depositoNoShowCapturaAuto', seccion: 'politicas', etiqueta: 'Cobrar la retención al marcar «no vino»', ayuda: 'Apagado, la cobras tú a mano. Una retención caduca a los 7 días.', sinonimos: ['capturar', 'penalizacion', 'no show'] },

  // --- Cobros
  { id: 'stripe', seccion: 'pagos', etiqueta: 'Stripe', ayuda: 'Cobra con tarjeta y el dinero va a tu cuenta.', sinonimos: ['conectar stripe', 'tarjeta', 'cobrar online', 'pago online', 'quiero cobrar', 'datafono', 'tap to pay'] },
  { id: 'redsys', seccion: 'pagos', etiqueta: 'TPV de tu banco', ayuda: 'Redsys, con Bizum si tu banco lo tiene.', sinonimos: ['redsys', 'bizum', 'tpv virtual', 'banco', 'caixabank', 'santander', 'bbva', 'fuc'] },
  { id: 'propinasActivo', seccion: 'pagos', etiqueta: 'Ofrecer propina', ayuda: 'Al pagar el total por QR o enlace. Va a quien atendió, y no en la señal.', sinonimos: ['propina', 'tip', 'bote'] },
  { id: 'propinasSugeridas', seccion: 'pagos', etiqueta: 'Propinas sugeridas', ayuda: voz('Los tres botones que ve la clienta.', 'Los tres botones que ve el cliente.'), sinonimos: ['porcentaje de propina'] },

  // --- Fiscal
  { id: 'nif', seccion: 'fiscal', etiqueta: 'NIF', ayuda: 'Sale como emisor en tus tickets y facturas.', sinonimos: ['cif', 'dni', 'identificacion fiscal'] },
  { id: 'razon_social', seccion: 'fiscal', etiqueta: 'Razón social', ayuda: 'El nombre de la empresa o del autónomo.', sinonimos: ['autonomo', 'empresa', 'titular', 'nombre fiscal'] },
  { id: 'domicilio_fiscal', seccion: 'fiscal', etiqueta: 'Domicilio fiscal', sinonimos: ['direccion fiscal', 'codigo postal fiscal', 'poblacion'] },
  { id: 'serie_defecto', seccion: 'fiscal', etiqueta: 'Serie de los tickets', ayuda: 'El prefijo de la numeración. Normalmente «A».', sinonimos: ['numeracion', 'numero de factura', 'prefijo'] },
  { id: 'tipo_iva_defecto', seccion: 'fiscal', etiqueta: 'IVA', ayuda: 'El tipo por defecto. Confírmalo con tu asesor.', sinonimos: ['impuesto', '21', 'tipo impositivo'] },
  { id: 'territorio', seccion: 'fiscal', etiqueta: 'Territorio', ayuda: 'País Vasco y Navarra tienen su propio sistema.', sinonimos: ['pais vasco', 'navarra', 'foral', 'ticketbai', 'batuz'] },
  { id: 'aplica_verifactu', seccion: 'fiscal', etiqueta: 'Libro de tickets encadenado', ayuda: 'Apágalo si estás en SII, en módulos o en territorio foral.', sinonimos: ['verifactu', 'huella', 'antifraude', 'sii', 'modulos'] },

  // --- Avisos
  { id: 'notifConfirmacionActiva', seccion: 'notificaciones', etiqueta: 'Confirmación de la cita', ayuda: 'Con la fecha, la hora y un enlace para gestionarla.', sinonimos: ['cita confirmada', 'whatsapp'] },
  { id: 'notifRecordatorioActiva', seccion: 'notificaciones', etiqueta: 'Recordatorio', ayuda: 'Para que no se olviden. Reduce las citas perdidas.', sinonimos: ['recordar cita', 'aviso previo', 'horas antes', 'whatsapp', 'olvidos'] },
  { id: 'notifResenaActiva', seccion: 'notificaciones', etiqueta: 'Pedir una reseña', ayuda: voz('Después de la cita, invita a la clienta a opinar.', 'Después de la cita, invita al cliente a opinar.'), sinonimos: ['opinion', 'valoracion', 'estrellas'] },
  { id: 'notifSenalActiva', seccion: 'notificaciones', etiqueta: 'Enlace de pago de la señal', ayuda: 'Si el servicio pide señal, le llega el enlace para pagarla.', sinonimos: ['pagar senal', 'deposito'] },
  { id: 'notifRetrasoActiva', seccion: 'notificaciones', etiqueta: 'Aviso de retraso', ayuda: 'Si reorganizas por un retraso, avisa a quien cambia de hora.', sinonimos: ['nueva hora', 'cambio de hora', 'llegamos tarde'] },
  { id: 'notifCumpleanosActiva', seccion: 'notificaciones', etiqueta: 'Felicitar el cumpleaños', ayuda: 'Una vez al año, a quien tenga fecha de nacimiento y teléfono.', sinonimos: ['cumpleanos', 'felicitacion', 'regalo', 'descuento de cumpleanos'] },
  { id: 'notifNoMolestar', seccion: 'notificaciones', etiqueta: 'No molestar', ayuda: 'Recordatorios y reseñas esperan a que acabe la franja. Lo urgente sale igual.', sinonimos: ['noche', 'de madrugada', 'horario de envio', 'mensajes de noche', 'a deshoras'] },

  // --- Lista de espera
  { id: 'listaEsperaMatchingActivo', seccion: 'lista_espera', etiqueta: 'Ofrecer huecos sola', ayuda: 'Si se libera una cita, avisa por WhatsApp a la mejor candidata.', sinonimos: ['automatico', 'avisar', 'matching', 'cancelan', 'rellenar hueco'] },
  { id: 'listaEsperaVentanaMin', seccion: 'lista_espera', etiqueta: 'Tiempo para contestar', ayuda: 'Lo que tiene cada candidata antes de pasar a la siguiente.', sinonimos: ['ventana', 'respuesta'] },
  { id: 'listaEsperaMaxBloqueoHoras', seccion: 'lista_espera', etiqueta: 'Reservar el hueco como mucho', ayuda: 'Tope mientras se recorre la lista.', sinonimos: ['bloqueo', 'retener hueco'] },
  { id: 'listaEsperaDesbloqueoDesde', seccion: 'lista_espera', etiqueta: 'El tope cuenta desde', ayuda: 'Desde el primer aviso, o se reinicia con cada candidata.', sinonimos: ['reiniciar'] },
  { id: 'listaEsperaAntelacionMinHoras', seccion: 'lista_espera', etiqueta: 'No ofrecer huecos a menos de', ayuda: 'Un hueco muy próximo no da tiempo a venir.', sinonimos: ['ultima hora', 'antelacion'] },
  { id: 'listaEsperaOfertaPideSenal', seccion: 'lista_espera', etiqueta: 'Pedir señal en la oferta', ayuda: 'Si el servicio tiene señal, hay que pagarla para quedarse el hueco.', sinonimos: ['deposito'] },
  { id: 'listaEsperaAvisarCaducado', seccion: 'lista_espera', etiqueta: 'Avisar si el hueco se pierde', ayuda: 'Mensaje a la candidata cuando otra persona se lo queda.', sinonimos: ['caducado', 'ocupado'] },

  // --- Resenas
  { id: 'link_resena_google', seccion: 'resenas', etiqueta: 'Reseñas de Google', ayuda: 'Pega tu enlace y sale un QR para el mostrador.', sinonimos: ['google business', 'ficha de google', 'qr de resenas', 'mas estrellas'] },
  { id: 'qr_resena', seccion: 'resenas', etiqueta: 'Reseñas en Mecha', ayuda: 'Tu página propia de opiniones, con su QR.', sinonimos: ['opiniones', 'qr', 'pedir opinion', 'pagina de resenas'] },

  // --- Accesos
  { id: 'invitar', seccion: 'accesos', etiqueta: 'Invitar a alguien', ayuda: 'Le llega un correo y elige su contraseña.', sinonimos: ['nueva empleada', 'alta', 'dar acceso', 'crear cuenta', 'nueva cuenta'] },
  { id: 'roles', seccion: 'accesos', etiqueta: 'Roles', ayuda: 'Qué ve cada persona: Profesional, Recepción, Dirección o Propietario.', sinonimos: ['permisos', 'quien ve la caja', 'quitar acceso', 'retirar acceso'] },
  { id: 'modo_acceso', seccion: 'accesos', etiqueta: 'Cómo entra tu equipo', ayuda: 'Cada persona con su correo, o un correo para todos con PIN.', sinonimos: ['tablet', 'mostrador', 'cuenta compartida', 'correo unico'] },
  { id: 'pin', seccion: 'accesos', etiqueta: 'PIN del propietario', ayuda: 'Protege tu caja y tus informes cuando todos entran con el mismo correo.', sinonimos: ['codigo', 'clave', 'proteger caja'] },

  // --- Comisiones
  { id: 'comisionBase', seccion: 'comisiones', etiqueta: 'Comisión', ayuda: 'Para quien no tenga una propia.', sinonimos: ['porcentaje', 'cuanto se lleva', 'comision base'] },
  { id: 'comisionBaseImporte', seccion: 'comisiones', etiqueta: 'Se calcula sobre', ayuda: 'El importe con IVA o sin él.', sinonimos: ['bruto', 'neto', 'sin iva'] },
  { id: 'comisionAddons', seccion: 'comisiones', etiqueta: 'Contar los extras', ayuda: 'Los extras de un servicio suman a la comisión.', sinonimos: ['complementos'] },
  { id: 'comisionPropinas', seccion: 'comisiones', etiqueta: 'Contar las propinas', ayuda: 'Las propinas suman a la comisión.', sinonimos: ['bote'] },
  { id: 'comision_pct', seccion: 'comisiones', etiqueta: 'Comisión por persona', ayuda: 'Un porcentaje distinto para alguien concreto.', sinonimos: ['comision de', 'cada empleada', 'individual'] },

  // --- Jornada
  { id: 'control_horario_exigir_fichaje', seccion: 'jornada', etiqueta: 'Recordar fichar al entrar', ayuda: 'A quien no haya fichado se le enseña el botón. No impide trabajar.', sinonimos: ['fichaje', 'aviso', 'entrada'] },
  { id: 'control_horario_bloquear', seccion: 'jornada', etiqueta: 'Exigir fichar para trabajar', ayuda: 'Bloquea la aplicación hasta fichar. La ley pide registrar, no bloquear.', sinonimos: ['bloquear', 'obligar a fichar'] },
  { id: 'control_horario_jornada_semanal', seccion: 'jornada', etiqueta: 'Jornada semanal', ayuda: 'Las horas de tu convenio. Es la referencia de los informes.', sinonimos: ['convenio', 'horas', '40 horas', 'contrato'] },
  { id: 'mi_jornada_mostrar_importes', seccion: 'jornada', etiqueta: 'Ver lo que ha cobrado', ayuda: 'En Mi jornada, cada persona ve sus cobros, propinas y ticket medio.', sinonimos: ['dinero', 'facturacion propia', 'importes'] },
  { id: 'mi_jornada_mostrar_comision', seccion: 'jornada', etiqueta: 'Ver su comisión', ayuda: 'Además, una estimación de lo que lleva ganado.', sinonimos: ['estimacion', 'ganado'] },

  // --- Tu cuenta
  { id: 'perfil', seccion: 'cuenta', etiqueta: 'Nombre y teléfono', ayuda: 'Como apareces en el equipo y en el historial.', sinonimos: ['mi nombre', 'apellidos'] },
  { id: 'contrasena', seccion: 'cuenta', etiqueta: 'Contraseña', ayuda: 'Al menos 8 caracteres.', sinonimos: ['clave', 'password', 'cambiar contrasena', 'seguridad', 'he olvidado'] },
  { id: 'idioma_app', seccion: 'cuenta', etiqueta: 'Idioma', ayuda: voz('Solo en este navegador. Lo que reciben tus clientas va en el idioma del portal.', 'Solo en este navegador. Lo que reciben tus clientes va en el idioma del portal.'), sinonimos: ['ingles', 'language', 'english'] },
  { id: 'tamanoTexto', seccion: 'cuenta', etiqueta: 'Tamaño del texto', ayuda: 'Agranda toda la aplicación. Se aplica al momento.', sinonimos: ['letra grande', 'no veo', 'zoom', 'tamano de letra', 'accesibilidad', 'letra pequena'] },
  { id: 'tema', seccion: 'cuenta', etiqueta: 'Aspecto', ayuda: 'Solo en este dispositivo. Automático sigue al del sistema.', sinonimos: ['modo oscuro', 'modo noche', 'tema', 'negro', 'oscuro', 'claro', 'de noche', 'pantalla negra', 'dark'] },
  { id: 'suscripcion', seccion: 'plan', etiqueta: 'Tu plan', ayuda: 'Qué incluye, cuánto cuesta y cómo cambiarlo.', sinonimos: ['esencial', 'estudio', 'cancelar suscripcion', 'tarjeta de mecha', 'factura de mecha'] },
  { id: 'enlace_referido', seccion: 'referidos', etiqueta: 'Tu enlace', ayuda: local('Cada salón que entra con él y paga, te baja la cuota.'), sinonimos: ['recomendar mecha', 'ganar descuento'] },
  { id: 'exportar', seccion: 'privacidad', etiqueta: 'Descargar tus datos', ayuda: voz('Un archivo con tus clientas, citas, cobros y equipo.', 'Un archivo con tus clientes, citas, cobros y equipo.'), sinonimos: ['copia de seguridad', 'backup', 'llevarme mis datos', 'portabilidad', 'json'] },
  { id: 'retencion', seccion: 'privacidad', etiqueta: voz('Anonimizar clientas antiguas', 'Anonimizar clientes antiguos'), ayuda: 'Borra los datos personales de quien lleva 3 años sin venir.', sinonimos: ['retencion', 'depurar', 'limpiar clientas', 'olvido'] },
  { id: 'eliminar_cuenta', seccion: 'privacidad', etiqueta: 'Eliminar tu cuenta', ayuda: local('Permanente. Si eres titular de un salón con datos, se tramita la baja.'), sinonimos: ['darme de baja', 'cerrar cuenta', 'borrar cuenta', 'irme', 'cerrar salon', 'dar de baja'] },
  { id: 'mensaje_soporte', seccion: 'soporte', etiqueta: 'Escribir a Mecha', ayuda: 'Te responde una persona del equipo.', sinonimos: ['ayuda', 'duda', 'no funciona', 'sugerencia', 'queja'] },
  { id: 'puesta_en_marcha', seccion: 'soporte', etiqueta: 'Repetir la puesta en marcha', ayuda: 'Vuelve al asistente del principio.', sinonimos: ['onboarding', 'empezar de nuevo', 'tutorial', 'guia'] },
];

const SECCION_POR_ID = new Map(SECCIONES.map((s) => [s.id, s]));
const AJUSTE_POR_ID = new Map(AJUSTES.map((a) => [a.id, a]));
const GRUPO_POR_ID = new Map(GRUPOS.map((g) => [g.id, g]));

export const seccionDe = (id: string): Seccion | undefined => SECCION_POR_ID.get(id);
export const ajusteDe = (id: string): Ajuste | undefined => AJUSTE_POR_ID.get(id);
export const grupoDe = (id: string): Grupo | undefined => GRUPO_POR_ID.get(id as GrupoId);
export const seccionEnUso = (s: Seccion | undefined): boolean => enUso(s) && !(s?.sinClub && clubEncendido());
// Las de un grupo que este negocio usa. Quien las pinta se suscribe al perfil (usePerfilNegocio) y al club.
export const seccionesDe = (grupo: GrupoId): Seccion[] => SECCIONES.filter((s) => s.grupo === grupo && seccionEnUso(s));
// Un ajuste se ve si su modulo esta en uso y el de su seccion tambien.
export const ajusteEnUso = (a: Ajuste | undefined): boolean => !a || (enUso(a) && seccionEnUso(SECCION_POR_ID.get(a.seccion)));

export type Destino =
  | { tipo: 'portada' }
  | { tipo: 'grupo'; grupo: Grupo }
  | { tipo: 'seccion'; grupo: Grupo; seccion: Seccion };

// Traduce el `?tab=` a un sitio. Lo que no se reconoce va a la portada: un enlace viejo no puede
// dejar a nadie en una pantalla en blanco.
export function destinoDe(tab: string | null | undefined): Destino {
  if (tab) {
    const seccion = seccionDe(tab);
    if (seccion) return { tipo: 'seccion', grupo: GRUPO_POR_ID.get(seccion.grupo)!, seccion };
    const grupo = grupoDe(tab);
    if (grupo) return { tipo: 'grupo', grupo };
  }
  return { tipo: 'portada' };
}
