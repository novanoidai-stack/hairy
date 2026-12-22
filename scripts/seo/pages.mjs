// Spec de contenido para las paginas SEO de long-tail (nicho, modulo, comparativa).
// Source-of-truth commiteado en git; el HTML se regenera como artefacto de build.
//
// Cada pagina lleva contenido unico (no plantillas repetidas) orientado a la
// intencion de busqueda del long-tail. El generador produce H1, lead, bloques,
// FAQ visible (que ademas alimenta el JSON-LD FAQPage) y CTA.

// Cuando se comprobaron por ultima vez las tarifas de los competidores. Pasados 6 meses,
// el vigilante claims-competencia avisa: un precio ajeno caduca solo.
// Booksy y Treatwell se releyeron el 22 dic 2026; Fresha y Square siguen siendo del 6 nov. Manda la
// fecha mas antigua: es la que caduca antes.
export const COMPARATIVAS_REVISADAS = '2026-11-06';

// Ultima vez que se reescribieron de verdad las landings: de aqui sale su `lastmod` en el sitemap.
export const LANDINGS_REVISADAS = '2026-12-22';

export const LANDING_PAGES = [
  /* ============================ NICHOS ============================ */
  {
    slug: 'software-barberia',
    tipo: 'nicho',
    h1: 'Software para barberías: agenda, caja y barba, sin letra pequeña',
    title: 'Software para barberías 2026 | Agenda y caja con IA — Mecha',
    description: 'Software para barberías con agenda inteligente, fichajes legales, libro de tickets y un asistente que atiende WhatsApp por ti. Desde 39 €/mes, sin comisiones.',
    lead: 'Mecha es el software de gestión pensado para barberías: una agenda que entiende que un afeitado de navaja y un corte no duran lo mismo, una caja que cuadra sola y un asistente de IA que atiende WhatsApp y cobra la señal cuando un cliente pide hora fuera de horario. Sin comisiones por reserva y sin permanencia.',
    bullets: [
      { titulo: 'Agenda que respeta los tiempos reales de la barbería', texto: 'Cada servicio lleva su duración real. Si un servicio tiene tiempo de reposo (un tinte o tratamiento de barba) o encadena dos manos, la agenda lo coloca solo y te avisa de los huecos muertos que podrías estar aprovechando.' },
      { titulo: 'Barbería y peluquería en la misma cuenta', texto: 'Si combinas servicio de señor y señora, tarifas de barba, corte y color, todo convive sin duplicar clientes ni agendas. Servicios combinables y precios por profesional.' },
      { titulo: 'Fichaje legal del personal', texto: 'Registro de jornada inalterable que cumple el art. 34.9 del Estatuto de los Trabajadores, con entradas, salidas, pausas y correcciones con doble conformidad. Descargable en PDF para una inspección.' },
      { titulo: 'Libro de tickets inalterable', texto: 'Tickets y facturas con cadena SHA-256 y numeración correlativa según el RD 1007/2023; el QR de cotejo y el envío a Hacienda están en desarrollo. Sin otro programa de facturación encimado.' },
      { titulo: 'Asistente que atiende WhatsApp 24/7', texto: 'Reserva citas, consulta el catálogo y cobra la señal por Stripe cuando alguien escribe fuera de horario. La barbería sigue vendiendo aunque estés cortando.' },
      { titulo: 'Sin comisiones por reserva', texto: 'No cobramos un porcentaje de cada cita ni de cada cobro. Precios cerrados desde 39 €/mes, hasta 15 profesionales.' }
    ],
    faqs: [
      { q: '¿Es Mecha un software solo para barberías o sirve para peluquería también?', a: 'Mecha sirve para barberías, peluquerías mixtas y centros de estética. Si tu local combina servicio de señor y señora, lo llevas en una sola cuenta con tarifas, profesionales y agenda unificados.' },
      { q: '¿Puedo pasar mi agenda de papel o de otro programa a Mecha?', a: 'Sí. Puedes importar tus clientes y tu agenda desde Booksy o Fresha en unos 10 minutos, o subir una foto de tu agenda de papel y el importador IA de Mecha la convierte en datos.' },
      { q: '¿El registro de jornada de Mecha sirve para una inspección de trabajo?', a: 'Sí. El fichaje es inalterable, registra hora del servidor, conserva los datos 4 años y se exporta en PDF/CSV. Las correcciones requieren doble conformidad de empresa y empleado, como pide la norma.' },
      { q: '¿Cobra Mecha comisión por cada reserva o cobro?', a: 'No. Mecha tiene precios cerrados (Esencial 39 €/mes, Estudio 59 €/mes, más IVA), sin comisión por reserva ni por cobro. Puedes cobrar por Stripe, Redsys o Bizum sin que Mecha se lleve un porcentaje.' },
      { q: '¿Necesito un datáfono aparte para cobrar con tarjeta?', a: 'No es obligatorio. Con Stripe o Redsys conectado, al cobrar una cita sacas un QR: el cliente lo escanea y paga con tarjeta en su móvil. Si ya tienes datáfono, puedes seguir usándolo. Cobrar acercando la tarjeta a tu móvil todavía no está disponible.' }
    ]
  },
  {
    slug: 'software-estetica',
    tipo: 'nicho',
    h1: 'Software para centros de estética y belleza: agenda, señales y fichas',
    title: 'Software para centros de estética 2026 | Con IA — Mecha',
    description: 'Software para centros de estética y belleza: agenda con señal anti no-show, fichas técnicas, caja, campañas y libro de tickets. Desde 39 €/mes, sin comisiones.',
    lead: 'Mecha lleva la operativa de los centros de estética y belleza: una agenda que no se come los huecos de los servicios largos, señales que eliminan las citas que no se presentan, fichas técnicas de cada clienta y un asistente de IA que atiende WhatsApp y cobra por ti. Todo en un solo software, sin comisiones por reserva.',
    bullets: [
      { titulo: 'Señal anti no-show que protege tu agenda', texto: 'Depósito obligatorio por enlace (Stripe) configurable por perfil de riesgo: clientas VIP sin señal, nuevas con un 20% y reincidentes en no-show con el 100%. Si no vienen, cobras el hueco.' },
      { titulo: 'Fichas técnicas y memoria de cada tratamiento', texto: 'Alergias y alertas sanitarias visibles, fotos antes/despues, historial de servicios y productos de homecare recomendados. Todo en la ficha de la clienta.' },
      { titulo: 'Agenda para servicios largos y combinados', texto: 'Tiempos de reposo aprovechados (mientras un producto actúa, atiendes a otra clienta) y servicios que encadenan varias manos sin descoordinar el día.' },
      { titulo: 'Campañas y fidelización', texto: 'Reactiva a tus clientas con campañas de WhatsApp, cumpleaños automatizados, bonos, tarjetas regalo y un programa de fidelización por niveles y referidos.' },
      { titulo: 'Caja, informes y libro de tickets integrados', texto: 'Cobro multi-pago (efectivo, tarjeta, bono), arqueo, informes de ingresos por profesional/servicio y libro de tickets encadenado con SHA-256, cuyo envío a la AEAT y QR de cotejo están en desarrollo. Un solo programa, no cinco.' },
      { titulo: 'Asistente de IA por WhatsApp y voz', texto: 'Da cita, contesta dudas y cobra la señal fuera de horario. Opcional y aparte del plan: se activa o se apaga cuando quieras.' }
    ],
    faqs: [
      { q: '¿Sirve Mecha para un centro de estética con varias salas y profesionales?', a: 'Sí. Cada profesional es una columna de agenda con sus servicios, duraciones, precios y horarios. Los servicios largos y los que combinan varias manos se colocan sin solaparse, y ves el salón completo en una sola pantalla.' },
      { q: '¿Cómo evito que las clientas no se presenten?', a: 'Con la señal anti no-show: activas el depósito por enlace (Stripe) y lo ajustas por perfil de riesgo. Además, los recordatorios automáticos por WhatsApp reducen los olvidos y avisan al salón de las reservas de riesgo.' },
      { q: '¿Puedo gestionar bonos, tarjetas regalo y campañas desde Mecha?', a: 'Sí. Venta y consumo de bonos, tarjetas regalo con movimientos, campañas de WhatsApp segmentadas, cumpleaños automáticos y un programa de fidelización con niveles, logros y referidos.' },
      { q: '¿Mecha cumple el RGPD para tratar datos de salud/estetica?', a: 'Mecha gestiona consentimientos, anonimización y retención, lleva auditoría inmutable de registros y te permite exportar o eliminar los datos de una clienta (derecho al olvido) bajo RGPD.' },
      { q: '¿Tengo que pagar comisión por cada reserva?', a: 'No. Precios cerrados (Esencial 39 €/mes, Estudio 59 €/mes, más IVA), sin comisión por reserva ni por cobro. Las señales y los cobros van por tu Stripe o tu Redsys/Bizum.' }
    ]
  },
  {
    slug: 'software-unas-manicura',
    tipo: 'nicho',
    h1: 'Software para salones de manicura y uñas: micro-citas y señales sin comisión',
    title: 'Software para salones de manicura y uñas 2026 | Con IA — Mecha',
    description: 'Software para salones de uñas, manicura y pedicura: agenda rápida, señales por Stripe para eliminar no-shows, recordatorios por WhatsApp y caja. Desde 39 €/mes.',
    lead: 'En los salones de uñas y nail art, cada 15 minutos cuentan. Mecha te ofrece una agenda visual que encaja micro-servicios, pedicuras y decoraciones sin solapes, cobra señal automática para evitar ausencias y atiende WhatsApp con IA 24/7 sin interrumpir tu trabajo.',
    bullets: [
      { titulo: 'Micro-slots para servicios express', texto: 'Configura citas de 15, 30 o 45 minutos según el tipo de manicura (semipermanente, acrílico, gel o express) y combina servicios adicionales (retirada, decoración) sin desajustar el horario.' },
      { titulo: 'Señales anti no-show para proteger tus huecos', texto: 'Cobra una señal por Stripe a clientas nuevas o con historial de ausencias. Si no asisten, el hueco queda compensado y la lista de espera se activa sola.' },
      { titulo: 'WhatsApp con IA que atiende mientras trabajas', texto: 'Chispa responde dudas de precios, muestra huecos libres y reserva citas mientras tienes las manos ocupadas con una clienta.' },
      { titulo: 'Fichas con fotos de diseños y preferencias', texto: 'Guarda fotos de diseños anteriores, colores favoritos y sensibilidades en la ficha de cada clienta para dar un servicio personalizado.' },
      { titulo: 'Libro de tickets inalterable y control de caja', texto: 'Cobro por tarjeta, Bizum o efectivo con tickets encadenados por SHA-256 --el envío a la AEAT está en desarrollo-- y arqueo diario sin errores.' }
    ],
    faqs: [
      { q: '¿Puedo combinar retirada de esmalte y manicura en una sola cita?', a: 'Sí. Mecha permite añadir complementos (add-ons) y servicios encadenados para que la clienta reserve el servicio principal y los extras con su duración real calculada.' },
      { q: '¿Cómo ayuda Mecha a evitar las cancelaciones de última hora?', a: 'Con el cobro de fianza/senal por enlace de Stripe y recordatorios interactivos por WhatsApp 24h antes que permiten confirmar o reagendar con un solo clic.' },
      { q: '¿Cobra Mecha un porcentaje de mis cobros de uñas?', a: 'No. Tarifa plana desde 39 €/mes sin comisiones por cita ni por volumen de facturación.' }
    ]
  },
  {
    slug: 'software-peluqueria-canina',
    tipo: 'nicho',
    h1: 'Software para peluquerías caninas y estética de mascotas: citas por raza y tamaño',
    title: 'Software para peluquería canina 2026 | Agenda y gestión — Mecha',
    description: 'Software de gestión para peluquerías caninas: agenda con tiempos de baño y secado por tamaño de raza, recordatorios WhatsApp, caja y fichas de mascotas. 0% comisiones.',
    lead: 'La peluquería canina requiere gestionar tiempos de baño, secador y corte según el tamaño y pelaje de cada mascota. Mecha adapta la agenda a los tiempos de secado (mientras un perro se seca en cabina, puedes bañar a otro), lleva el historial de cada mascota y cobra señales para evitar ausencias.',
    bullets: [
      { titulo: 'Tiempos de secado y baño optimizados', texto: 'Aprovecha los tiempos pasivos de secado en cabina para bañar o cepillar al siguiente perro, duplicando el flujo de trabajo del salón canino.' },
      { titulo: 'Fichas completas de mascota y propietario', texto: 'Registra raza, peso, carácter, alergias a champús, historial de cortes y teléfono del dueño en una ficha unificada.' },
      { titulo: 'Recordatorios por WhatsApp automáticos', texto: 'Avisa a los dueños antes de la cita y envía un mensaje automático cuando su perro este listo para ser recogido.' },
      { titulo: 'Caja, TPV y productos de higiene', texto: 'Venta de champús, correas y alimentación integrada con el cobro del servicio de peluquería.' }
    ],
    faqs: [
      { q: '¿Sirve Mecha para peluquerías caninas con varios bañeras y estilistas?', a: 'Sí. Puedes organizar la agenda por columnas de profesionales o puestos de trabajo (bañeras, mesas de corte) sin solapes.' },
      { q: '¿Puedo avisar al dueño cuando su mascota este lista?', a: 'Sí. Con un toque desde la agenda envías un WhatsApp notificando que el servicio ha terminado y pueden pasar a recogerla.' }
    ]
  },

  {
    slug: 'software-peluqueria-a-domicilio',
    tipo: 'nicho',
    h1: 'Software para peluquerías a domicilio: el trayecto también ocupa la agenda',
    title: 'Software para peluquería a domicilio: agenda con trayectos | Mecha',
    description: 'Agenda para peluqueros y barberos a domicilio: cada cita guarda la ida y la vuelta, el precio cambia por zona y tus clientes reservan desde casa por internet.',
    lead: 'Una cita a domicilio no dura lo que dura el corte: dura lo que tardas en llegar, cortar y volver. Mecha guarda ese tiempo en la agenda, cobra el desplazamiento aparte y deja que la gente reserve en su casa sin llamarte.',
    bullets: [
      { titulo: 'La ida y la vuelta ocupan de verdad', texto: 'Pones cuánto tardas y la agenda bloquea ese rato antes y después de la cita. Nadie puede reservar mientras conduces, ni por internet ni desde el salón.' },
      { titulo: 'Precio y trayecto por zona', texto: 'Pon un precio y un tiempo para cada grupo de códigos postales. Quien reserva escribe el suyo y ve lo que cuesta ir a su casa antes de confirmar.' },
      { titulo: 'Quién va y quién no', texto: 'Cada persona del equipo puede trabajar solo en el salón, solo a domicilio o en los dos sitios. La página de reservas enseña a quien toca.' },
      { titulo: 'Lo que no se puede hacer en casa', texto: 'Marca los servicios que solo se hacen en el salón, como unas mechas, y no se ofrecerán a domicilio.' },
      { titulo: 'El desplazamiento, en su línea', texto: 'Al cobrar sale aparte en el ticket. Si en la misma visita haces dos servicios, se cobra una vez.' },
      { titulo: 'También sin salón', texto: 'Si no tienes local y vas siempre a casa de tus clientes, funciona igual: enciende el domicilio y pon a todo el equipo a domicilio.' }
    ],
    faqs: [
      { q: '¿Cómo calculo lo que cobro por desplazarme?', a: 'Suma el tiempo de ida y vuelta por lo que te cuesta un minuto de trabajo, y los kilómetros. Si tu minuto cuesta 0,45 € y tardas 30 minutos en total, son 13,50 € antes de la gasolina. Tienes la cuenta del coste por minuto en nuestra guía para calcular precios.' },
      { q: '¿Mecha calcula la distancia hasta cada casa?', a: 'No. El tiempo y el precio los pones tú, uno general o uno por zona de códigos postales. Conoces tu ciudad mejor que un mapa: sabes dónde se aparca y dónde no.' },
      { q: '¿Mis clientes pueden reservar a domicilio por internet?', a: 'Sí, si lo activas. Eligen «A domicilio», escriben su código postal y su dirección, y ven solo las horas en las que cabe también el trayecto.' },
      { q: '¿Y si alguien vive fuera de mi zona?', a: 'Tú dices a qué códigos postales vas. Si el suyo no está, la página se lo dice antes de elegir hora.' },
      { q: '¿Cuánto cuesta?', a: 'Está en todos los planes, desde 39 €/mes más IVA, con hasta 15 personas en el equipo. El primer mes es gratis y sin tarjeta.' }
    ]
  },
  /* ============================ MODULOS ============================ */
  {
    slug: 'verifactu-peluqueria',
    tipo: 'modulo',
    h1: 'VeriFactu en peluquerías: la fecha es octubre de 2028',
    title: 'VeriFactu en peluquerías: fecha nueva (octubre de 2028) y qué hacer',
    description: 'El plazo de VeriFactu ha cambiado: los salones tienen que tener su programa adaptado antes del 6 de octubre de 2028. Qué es, a quién afecta y qué hacer ahora.',
    lead: 'El Real Decreto-ley 43/2026, de 24 de noviembre, volvió a mover el plazo. Según la Agencia Tributaria, quienes facturan con un programa tienen que tenerlo adaptado antes del 6 de octubre de 2028. Si has leído enero o julio de 2027, era el plazo anterior.',
    tituloBloques: 'Qué significa para tu salón',
    fuente: 'Fuente: nota informativa de la Agencia Tributaria sobre la ampliación del plazo de adaptación de los sistemas informáticos de facturación, actualizada el 10 de diciembre de 2026 (sede.agenciatributaria.gob.es). Los plazos ya han cambiado varias veces: compruébalo ahí o con tu asesoría.',
    bullets: [
      { titulo: 'Qué es', texto: 'Un reglamento (Real Decreto 1007/2023) que dice cómo tienen que ser los programas de facturación: que no se pueda borrar ni cambiar un ticket sin dejar rastro, que vayan encadenados y que lleven un código QR.' },
      { titulo: 'A quién afecta', texto: 'A empresas y autónomos que facturan con un programa. En el País Vasco y Navarra hay sistemas propios, como TicketBAI. Tu asesoría te dirá cuál te toca.' },
      { titulo: 'Qué hacer ahora', texto: 'Nada con prisas. Pregunta por escrito a tu programa de caja cómo y cuándo va a cumplir, y desconfía de quien te meta miedo con multas para enero.' },
      { titulo: 'Qué hace Mecha hoy', texto: 'Cada cobro entra en un libro de tickets encadenado con una huella SHA-256 y numeración correlativa. Un ticket no se borra: se rectifica, y queda el rastro.' },
      { titulo: 'Qué falta', texto: 'El envío de los registros a la AEAT, que está en desarrollo. El ticket ya imprime su código QR, pero no encontrará nada en Hacienda hasta que ese envío funcione.' },
      { titulo: 'Dentro de tu caja', texto: 'No hay que apuntar nada dos veces: cobras como siempre y el ticket se registra solo, con sus líneas y su IVA. Va en todos los planes.' }
    ],
    faqs: [
      { q: '¿Cuándo es obligatorio VeriFactu para una peluquería?', a: 'Antes del 6 de octubre de 2028, según la nota de la Agencia Tributaria del 10 de diciembre de 2026, que recoge el Real Decreto-ley 43/2026. La nota no distingue entre sociedades y autónomos.' },
      { q: '¿Me pueden multar en 2027 por no tener VeriFactu?', a: 'El plazo para tener el programa adaptado ya no es 2027. Lo que sigue prohibido desde antes, por la Ley 11/2021, es usar programas que permitan ocultar o borrar ventas.' },
      { q: '¿Qué tiene Mecha hoy y qué le falta?', a: 'Falta el envío a la AEAT, que está en desarrollo; hasta entonces, el QR que ya sale en el ticket no encuentra nada en Hacienda. Lo que ya funciona es el libro de tickets encadenado, que no se puede alterar sin dejar rastro.' },
      { q: '¿Tengo que comprar otro datáfono?', a: 'No. VeriFactu va del programa con el que haces los tickets, no del aparato con el que cobras la tarjeta.' },
      { q: '¿El libro de tickets está incluido en el precio?', a: 'Sí, en todos los planes, desde 39 €/mes más IVA, junto con la agenda, las fichas, la caja y los informes.' }
    ]
  },
  {
    slug: 'agenda-inteligente-peluqueria',
    tipo: 'modulo',
    h1: 'Agenda inteligente para peluquerías: tiempos de reposo, servicios encadenados y huecos',
    title: 'Agenda inteligente para peluquerías | Reposo y encadenados — Mecha',
    description: 'La agenda inteligente para peluquerías: detecta tiempos de reposo del tinte, encadena servicios entre profesionales, absorbe retrasos y aprovecha huecos muertos. Sin comisiones.',
    lead: 'La diferencia entre una agenda cualquiera y una agenda inteligente es que esta entiende cómo trabaja una peluquería. La de Mecha sabe que mientras un tinte reposa el sillón está libre para otro cliente, que una cita puede encadenar varias manos y que un retraso no debe arruinar el resto del día. Todo automático, y decides tú.',
    bullets: [
      { titulo: 'Tiempos muertos productivos', texto: 'Mientras un tinte o una decoloración reposa, la agenda libera el sillón y te ofrece meter a otro cliente en ese hueco. Tiempo que antes se perdía, ahora se factura.' },
      { titulo: 'Fases de la cita (activo - reposo - activo)', texto: 'Una cita con reposo se divide en sus fases reales. La agenda reserva el segundo bloque del mismo profesional y evita falsos conflictos.' },
      { titulo: 'Servicios encadenados entre profesionales', texto: 'Una clienta que hace color con una y corte con otra entra como una sola visita que fluye por el salón sin descoordinar a nadie.' },
      { titulo: 'Absorbe retrasos en cascada', texto: 'Si una cita se alarga, Mecha calcula el efecto dominó, recorta huecos muertos y te propone como recolocar el día. Propone: decides tu.' },
      { titulo: 'Lista de espera inteligente', texto: 'Cuando se libera un hueco, el sistema ofrece la cita a las clientas en lista de espera que encajan y manda el aviso por WhatsApp.' },
      { titulo: 'Estados de cita en vivo y drag & drop', texto: 'Pendiente, confirmada, en curso, completada, no-show. Mueve citas arrastrando, con validación de conflictos en tiempo real.' }
    ],
    faqs: [
      { q: '¿Qué son los tiempos muertos productivos de la agenda?', a: 'Son los tiempos de reposo de un servicio (por ejemplo, un tinte) en los que el sillón queda libre. La agenda de Mecha los detecta y te permite meter a otro cliente en ese hueco, aprovechando tiempo que antes se perdía.' },
      { q: '¿Puede la agenda encadenar un color con un corte aunque sean de profesionales distintos?', a: 'Sí. Los servicios encadenados multi-profesional permiten que una clienta haga color con una persona y corte con otra como una sola visita, reservando los bloques correctos de cada una.' },
      { q: '¿La IA reorganiza mi agenda sin mi permiso?', a: 'No. La IA de Mecha siempre propone y el salón aprueba. Ante un retraso te muestra como recolocar el día, con preview, y tu decides si lo aplicas.' },
      { q: '¿Sirve para evitar las citas que se quedan sin cubrir?', a: 'Sí. La lista de espera inteligente empareja huecos libres con clientas en espera y avisa por WhatsApp; los recordatorios automáticos reducen los olvidos.' },
      { q: '¿Necesito instalar algo para usar la agenda?', a: 'No. Mecha funciona en web, iOS y Android. La agenda se abre en el navegador del ordenador del salón y en el móvil, sin instalar nada.' }
    ]
  },
  {
    slug: 'fichaje-legal-peluqueria',
    tipo: 'modulo',
    h1: 'Fichaje legal para peluquerías: registro de jornada conforme al art. 34.9 ET',
    title: 'Fichaje legal para peluquerías | Registro de jornada art. 34.9 — Mecha',
    description: 'Registro de jornada legal para peluquerías y barberías: fichaje inalterable, entradas/salidas/pausas, correcciones con doble conformidad y exportación PDF/CSV. Cumple art. 34.9 ET.',
    lead: 'El registro de jornada es obligatorio y debe ser inalterable. Mecha lleva el fichaje legal de tu peluquería integrado con la agenda: el personal ficha entrada, salida y pausas con hora del servidor, las correcciones requieren doble conformidad y todo se exporta en PDF para una inspección de trabajo.',
    bullets: [
      { titulo: 'Registro inalterable', texto: 'Los fichajes no se pueden editar en silencio: cualquier cambio queda registrado. Conservación de 4 años, como exige el Estatuto de los Trabajadores.' },
      { titulo: 'Entradas, salidas y pausas', texto: 'El personal ficha con la hora del servidor (no la del dispositivo). Pausas, turnos partidos y horas extras quedan reflejados.' },
      { titulo: 'Correcciones con doble conformidad', texto: 'Para corregir un fichaje hacen falta empresa y empleado; si hay discrepancia, queda registrada. Cumple el criterio de la Inspección de Trabajo.' },
      { titulo: 'Exportable a PDF y CSV', texto: 'Descarga el control horario de cualquier periodo (por persona o por salón) en PDF o CSV para entregar en una inspección o al asesor laboral.' },
      { titulo: 'Integrado con la agenda', texto: 'El fichaje convive con la agenda de citas: ves jornada y citas del día en el mismo sitio, sin cambiar de programa.' },
      { titulo: 'Acceso compartido al fichaje', texto: 'Cada empleado ve su propio registro desde su cuenta; la dirección ve el del salón entero, con permisos por rol.' }
    ],
    faqs: [
      { q: '¿El registro de jornada de Mecha cumple la ley?', a: 'Sí. Es inalterable, con hora del servidor, conserva los datos 4 años y las correcciones requieren doble conformidad de empresa y empleado. Cumple el art. 34.9 del Estatuto de los Trabajadores y el criterio de la Inspección de Trabajo.' },
      { q: '¿Cómo se ficha en Mecha?', a: 'Cada persona ficha la entrada, la salida y las pausas desde su cuenta (en el móvil o en el ordenador del salón). La hora es la del servidor, no la del dispositivo, para que no se pueda manipular.' },
      { q: '¿Qué pasa si hay que corregir un fichaje?', a: 'La corrección necesita conformidad de empresa y empleado. Si hay discrepancia, queda registrada. Nunca se borra la traza del fichaje original.' },
      { q: '¿Puedo entregar el control horario en una inspección?', a: 'Sí. Exportas el control horario del periodo que sea, por persona o por salón, en PDF o CSV listo para presentar a la Inspección de Trabajo o al asesor.' },
      { q: '¿El fichaje legal va incluido en el plan?', a: 'Sí. El registro de jornada está dentro del plan Esencial (39 €/mes más IVA), junto con la agenda, las fichas de cliente, la caja, los informes y el libro de tickets.' }
    ]
  },
  {
    slug: 'reducir-no-shows-peluqueria',
    tipo: 'modulo',
    h1: 'Reducir los no-shows en peluquerías: señales, recordatorios y detección de riesgo',
    title: 'Reducir no-shows en peluquerías | Señales y recordatorios — Mecha',
    description: 'Reduce las ausencias (no-shows) en tu peluquería con señales por Stripe, recordatorios por WhatsApp y detección de clientas de riesgo. Sin comisiones. Desde 39 €/mes.',
    lead: 'Una clienta que no viene es un hueco que no facturas. Mecha ataca los no-shows en peluquería desde tres lados: recordatorios automáticos por WhatsApp, señal anti no-show por Stripe (con depósito según el riesgo de cada clienta) y detección temprana de las reservas que tienen pinta de quedarse sin cubrir.',
    bullets: [
      { titulo: 'Señal anti no-show por Stripe', texto: 'Cobro de depósito por enlace, configurable por perfil: clientas VIP sin señal, nuevas con un 20% y reincidentes en no-show con el 50-100%. El hueco deja de ser gratis.' },
      { titulo: 'Depósitos dinámicos por riesgo', texto: 'Mecha calcula el riesgo de no-show de cada clienta según su historial y ajusta el depósito. Fidelidad sin depósito manda sobre el riesgo.' },
      { titulo: 'Recordatorios por WhatsApp', texto: 'Avisos automáticos antes de la cita y, si lo activa el salón, conversación bidireccional: la clienta confirma, cambia o cancela desde el chat.' },
      { titulo: 'Detección de riesgo en la ficha', texto: 'Cada clienta lleva un indicador de riesgo de no-show visible. Sabes a quién conviene pedir señal antes de reservar.' },
      { titulo: 'Aviso de reservas de riesgo', texto: 'Mecha vigila la agenda y avisa de las reservas que tienen pinta de quedarse sin cubrir para que las confirmes a mano o las ofrezcas a la lista de espera.' },
      { titulo: 'Lista de espera que rellena los huecos', texto: 'Si alguien cancela, el sistema ofrece el hueco a las clientas en lista de espera que encajan y manda el aviso por WhatsApp.' }
    ],
    faqs: [
      { q: '¿Cómo funciona la señal anti no-show de Mecha?', a: 'Activas el depósito por enlace (Stripe) y lo ajustas por perfil de riesgo: clientas VIP sin señal, nuevas con un 20% y reincidentes con el 50-100%. Si la clienta no viene, cobras el hueco.' },
      { q: '¿La señal asusta a mis clientas habituales?', a: 'No tiene por qué. El depósito es dinámico: las clientas VIP o fieles no pagan señal. La fidelidad sin depósito manda sobre el riesgo, así que solo pagarán señal quienes tienen historial de no-show.' },
      { q: '¿Los recordatorios por WhatsApp reducen de verdad los no-shows?', a: 'Sí. La mayoría de los no-shows son olvidos. Un recordatorio automático antes de la cita, con opción de confirmar o cancelar por WhatsApp, evita buena parte de ellos.' },
      { q: '¿Cómo sé qué clientas tienen más riesgo de no-show?', a: 'Mecha asigna un indicador de riesgo a cada clienta según su historial y te lo muestra en la ficha y al crear la cita. Además avisa de las reservas concretas que tienen pinta de quedarse sin cubrir.' },
      { q: '¿Cobráis comisión por cada señal o cobro?', a: 'No. Las señales y los cobros van por tu Stripe o tu Redsys/Bizum. Mecha tiene precios cerrados (desde 39 €/mes más IVA), sin comisión por reserva ni por cobro.' }
    ]
  },

  /* ============================ COMPARATIVAS ============================ */
  // Solo tarifas y funciones que el propio competidor publica, comprobadas en su web en la
  // fecha de COMPARATIVAS_REVISADAS. Lo que no se puede comprobar no se afirma: decir de un
  // rival algo falso es competencia desleal (art. 5, 9 y 10 de la Ley 3/1991), y estas paginas
  // llegaron a atribuir a los rivales cifras que ellos no publican y funciones que si tienen. Lo que diferencia a Mecha va en positivo.
  {
    slug: 'alternativa-booksy',
    tipo: 'comparativa',
    competidor: 'Booksy',
    h1: 'Alternativa a Booksy: cuota fija con todo tu equipo incluido',
    title: 'Alternativa a Booksy 2026 | Cuota fija, con IA — Mecha',
    description: 'Mecha frente a Booksy: cuota fija con hasta 15 profesionales incluidos, agenda con tiempos de reposo, IA que atiende WhatsApp y fichaje legal. Migra en 10 minutos.',
    lead: 'Si buscas una alternativa a Booksy, Mecha te da agenda y reserva online con una cuota fija que no sube por empleado, una agenda pensada para el color y una IA que atiende WhatsApp. Aquí tienes la comparación con las tarifas públicas de Booksy.',
    fuente: 'Tarifas públicas de Booksy en España (biz.booksy.com), consultadas el 22 de diciembre de 2026. Pueden cambiar: compruébalas antes de decidir.',
    bullets: [
      { titulo: 'Cuota fija con todo el equipo', texto: 'Booksy cuesta 34,99 €/mes más 8 € por cada empleado adicional, IVA aparte. Mecha cuesta desde 39 €/mes más IVA con hasta 15 profesionales incluidos: a partir de dos personas, sale más barato.' },
      { titulo: 'Ninguna comisión por cliente nuevo', texto: 'Con Boost, que es opcional, Booksy cobra el 30% de la primera visita de cada cliente nuevo, hasta 50 € más IVA. En Mecha no hay comisión por reserva ni por cliente.' },
      { titulo: 'Una agenda que entiende el tinte', texto: 'Tiempos muertos productivos, fases activo-reposo-activo y servicios encadenados entre profesionales. La agenda de Mecha está hecha para cómo trabaja una peluquería.' },
      { titulo: 'IA que atiende WhatsApp 24/7', texto: 'Un asistente que da cita, contesta dudas y cobra la señal fuera de horario. Es un addon que activas cuando quieras.' },
      { titulo: 'Libro de tickets y fichaje legal incluidos', texto: 'Libro de tickets encadenado con SHA-256 --su envío a la AEAT y el QR de cotejo están en desarrollo-- y registro de jornada conforme al art. 34.9 ET, dentro del plan.' },
      { titulo: 'Tu portal, solo tuyo', texto: 'Tu clienta reserva en un portal con tu marca, sin ver otros salones. Tus datos son tuyos y los exportas cuando quieras.' },
      { titulo: 'Migración desde Booksy en 10 minutos', texto: 'Importas tus clientes y tu agenda desde Booksy de forma asistida, o subes una foto de tu agenda y el importador IA de Mecha la convierte en datos.' }
    ],
    comparativa: [
      { aspecto: 'Cuota mensual', mecha: 'Desde 39 € + IVA', otro: '34,99 € + IVA' },
      { aspecto: 'Por cada empleado adicional', mecha: '0 € (hasta 15 profesionales)', otro: '8 €/mes + IVA' },
      { aspecto: 'Comisión por reserva', mecha: '0%', otro: '0%' },
      { aspecto: 'Comisión por cliente nuevo', mecha: '0%', otro: 'Con Boost (opcional): 30% de la primera visita, hasta 50 € + IVA' },
      { aspecto: 'Cobros online', mecha: 'Tu pasarela (Stripe o Redsys), sin recargo de Mecha', otro: 'Pagos móviles: 2% + 0,15 €' },
      { aspecto: 'Permanencia', mecha: 'Sin permanencia', otro: 'Sin permanencia' }
    ],
    faqs: [
      { q: '¿Por qué cambiar de Booksy a Mecha?', a: 'Porque Mecha tiene una cuota fija que no sube por empleado (hasta 15 profesionales), una agenda pensada para peluquería con tiempos de reposo y servicios encadenados, IA que atiende WhatsApp y fichaje legal incluido.' },
      { q: '¿Puedo migrar mis clientes y mi agenda desde Booksy?', a: 'Sí. La migración desde Booksy es asistida y suele tardar unos 10 minutos. También puedes subir una foto de tu agenda de papel y el importador IA de Mecha la convierte en datos.' },
      { q: '¿Cobra Booksy por las reservas de mis clientes?', a: 'No por las reservas de tus clientes. Solo si activas Boost cobra el 30% de la primera visita de cada cliente nuevo, hasta 50 € más IVA. Mecha no cobra comisión en ningún caso: Esencial 39 €/mes y Estudio 59 €/mes, más IVA.' },
      { q: 'En Mecha, ¿mis clientes ven a otros salones?', a: 'En tu portal de reservas, no: tu clienta reserva sin ver otros salones. Mecha tiene además un directorio público al que puedes apuntarte si quieres, sin comisión por los clientes que te lleguen. Tus datos son tuyos y los exportas cuando quieras.' },
      { q: '¿Qué hace diferente a Mecha?', a: 'Agenda con tiempos muertos productivos y servicios encadenados, IA conversacional por WhatsApp y voz, libro de tickets inalterable con cadena SHA-256, fichaje legal y depósitos dinámicos por riesgo de no-show.' }
    ]
  },
  {
    slug: 'alternativa-fresha',
    tipo: 'comparativa',
    competidor: 'Fresha',
    h1: 'Alternativa a Fresha: cuota fija y sin tarifa por cliente nuevo',
    title: 'Alternativa a Fresha 2026 | Sin comisiones, con IA — Mecha',
    description: 'Mecha frente a Fresha: cuota fija con hasta 15 profesionales incluidos, sin tarifa por cliente nuevo, agenda con reposos, IA que atiende WhatsApp y fichaje legal.',
    lead: 'Si buscas una alternativa a Fresha, Mecha te ofrece agenda y reserva online con una cuota fija y sin tarifa por cliente nuevo. Además, una agenda hecha para peluquería, con tiempos de reposo y servicios encadenados, y una IA que atiende WhatsApp. Aquí tienes la comparación con las tarifas públicas de Fresha.',
    fuente: 'Tarifas públicas de Fresha en España (fresha.com/es/pricing), consultadas en noviembre de 2026. Fresha no indica en esa página el porcentaje de su tarifa por cliente nuevo. Pueden cambiar: compruébalas antes de decidir.',
    bullets: [
      { titulo: 'Cuota fija, sin tarifa por cliente nuevo', texto: 'Fresha aplica una tarifa única a cada cliente nuevo que llega por su marketplace. Mecha tiene precios cerrados desde 39 €/mes más IVA, sin porcentaje por reserva ni por cliente.' },
      { titulo: 'Agenda inteligente de peluquería', texto: 'Tiempos muertos productivos, fases activo-reposo-activo, servicios encadenados multi-profesional y absorción automática de retrasos en cascada.' },
      { titulo: 'IA conversacional 24/7', texto: 'Un asistente que atiende WhatsApp y (opcional) la voz: da cita, consulta el catálogo y cobra la señal fuera de horario.' },
      { titulo: 'Libro de tickets y registro de jornada', texto: 'Libro de tickets con cadena SHA-256 --su envío a la AEAT y el QR de cotejo están en desarrollo-- y fichaje legal conforme al art. 34.9 ET, integrados en el plan.' },
      { titulo: 'Tu portal, solo tuyo', texto: 'Tu clienta reserva en un portal con tu marca, sin ver otros salones. Exportas tus datos cuando quieras.' },
      { titulo: 'Migración desde Fresha en 10 minutos', texto: 'Importas clientes y agenda desde Fresha de forma asistida, o subes una foto de tu agenda y el importador IA la convierte en datos.' }
    ],
    comparativa: [
      { aspecto: 'Cuota mensual', mecha: 'Desde 39 € + IVA, hasta 15 profesionales', otro: '19,95 € (una persona) o 12,95 € por miembro del equipo' },
      { aspecto: 'Cliente nuevo del marketplace', mecha: '0%', otro: 'Tarifa única por cliente nuevo' },
      { aspecto: 'Cobros online', mecha: 'Tu pasarela (Stripe o Redsys), sin recargo de Mecha', otro: '1,29%' },
      { aspecto: 'Cobros en persona', mecha: 'Tu datáfono, sin recargo de Mecha', otro: '0,99%' }
    ],
    faqs: [
      { q: '¿Por qué cambiar de Fresha a Mecha?', a: 'Porque Mecha no aplica tarifa por cliente nuevo, tiene una agenda pensada para peluquería (tiempos de reposo, servicios encadenados), IA que atiende WhatsApp y fichaje legal incluido, con una cuota fija que no sube por empleado hasta 15 profesionales.' },
      { q: '¿Mecha es más barata que Fresha?', a: 'Depende de tu salón. Una persona sola paga menos cuota en Fresha (19,95 €). Con cuatro profesionales la cuota de Fresha ya supera a la de Mecha (51,80 € frente a 39 €, sin contar impuestos), y a eso se suma su tarifa por cada cliente nuevo del marketplace.' },
      { q: '¿Puedo migrar mis clientes y mi agenda desde Fresha?', a: 'Sí. La migración desde Fresha es asistida y suele tardar unos 10 minutos. También puedes subir una foto de tu agenda de papel y el importador IA de Mecha la convierte en datos.' },
      { q: '¿Mecha me obliga a usar un datáfono propio?', a: 'No. Puedes cobrar con el datáfono de tu banco o conectar Stripe o Redsys. Mecha no añade comisión: pagas solo la de tu banco o tu pasarela.' }
    ]
  },
  {
    slug: 'alternativa-treatwell',
    tipo: 'comparativa',
    competidor: 'Treatwell',
    h1: 'Alternativa a Treatwell: sin comisión por cliente nuevo y sin permanencia',
    title: 'Alternativa a Treatwell 2026 | 0% comisiones — Mecha',
    description: 'Mecha frente a Treatwell: 0% de comisión, sin permanencia, agenda con tiempos de reposo e IA por WhatsApp. Treatwell cobra un 25% en la primera reserva de cada cliente nuevo.',
    lead: 'Treatwell cobra un 25% más IVA en la primera reserva de cada cliente nuevo de su marketplace, además de su cuota: desde 29 €/mes, o 149 € al año con doce meses de permanencia. Mecha es una cuota fija desde 39 €/mes más IVA, sin comisiones ni permanencia, con una agenda pensada para peluquería.',
    fuente: 'Tarifas públicas de Treatwell en España (treatwell.es/partners/precios), consultadas el 22 de diciembre de 2026. Pueden cambiar: compruébalas antes de decidir.',
    bullets: [
      { titulo: '0% comisiones frente al 25% de Treatwell', texto: 'Cada cliente nuevo del marketplace le cuesta a tu salón el 25% de su primera reserva, más IVA. En Mecha no hay comisión: lo que facturas es tuyo.' },
      { titulo: 'Sin permanencia', texto: 'El plan anual de Treatwell, el más barato, tiene una duración mínima de 12 meses. En Mecha pagas mes a mes y te vas cuando quieras.' },
      { titulo: 'Tu portal, solo tuyo', texto: 'En un marketplace tu clienta ve otros salones junto al tuyo. En Mecha tu portal de reservas es privado y exclusivo de tu marca.' },
      { titulo: 'Agenda especializada en peluquería y color', texto: 'Gestiona fases de reposo de tinte, balayage y tratamientos, y aprovecha esos huecos para otras citas.' },
      { titulo: 'Libro de tickets y control horario incluidos', texto: 'Facturas encadenadas con SHA-256 --su envío a la AEAT y el QR de cotejo están en desarrollo-- y registro inalterable de jornada para inspecciones laborales dentro de tu cuota.' },
      { titulo: 'Migración asistida en 10 minutos', texto: 'Traspasa tu base de datos de clientes desde Treatwell de forma rápida y segura.' }
    ],
    comparativa: [
      { aspecto: 'Comisión por cliente nuevo', mecha: '0%', otro: '25% + IVA en su primera reserva' },
      { aspecto: 'Comisión por reservas repetidas', mecha: '0%', otro: '0%' },
      { aspecto: 'Cobros online', mecha: 'Tu pasarela (Stripe o Redsys), sin recargo de Mecha', otro: '2% + IVA' },
      { aspecto: 'Cuota', mecha: '39 o 59 €/mes + IVA', otro: '29 o 49 €/mes + IVA; pagando el año, 149 o 249 € + IVA' },
      { aspecto: 'Permanencia', mecha: 'Sin permanencia', otro: '12 meses en el plan anual' },
      { aspecto: 'Clientes nuevos', mecha: 'No es un marketplace: los traes tú', otro: 'Te da visibilidad en su marketplace' }
    ],
    faqs: [
      { q: '¿Cuánto puedo ahorrar al cambiarme de Treatwell a Mecha?', a: 'Un salón que capta 20 clientas nuevas al mes en Treatwell con un ticket medio de 45 € paga unos 225 € al mes en comisiones (2.700 € al año), más IVA y su cuota. Con Mecha pagas 39 € al mes más IVA. Ten en cuenta que esas clientas te las trae su marketplace: si dependes de él para llenar, haz la cuenta de cuántas repiten antes de dejarlo.' },
      { q: '¿Pierdo a mis clientes si dejo Treatwell?', a: 'No. Puedes exportar el listado de clientes de Treatwell e importarlo en Mecha en 10 minutos. Tus clientas reservarán en tu nuevo enlace privado sin ver otros salones.' }
    ]
  },
  {
    slug: 'alternativa-square-appointments',
    tipo: 'comparativa',
    competidor: 'Square Appointments',
    h1: 'Alternativa a Square Appointments: software especializado en peluquería con IA',
    title: 'Alternativa a Square Appointments 2026 | Peluquerías — Mecha',
    description: 'Mecha frente a Square Appointments: agenda con tiempos de reposo, fichas técnicas con fórmulas de color, IA por WhatsApp y control horario laboral. Desde 39 €/mes.',
    lead: 'Square Appointments es un sistema de citas y cobros para todo tipo de negocios. Mecha es software vertical diseñado para peluquerías: entiende que un tinte tiene tiempos de reposo, guarda fórmulas técnicas exactas e incluye el registro de jornada en todos los planes.',
    fuente: 'Tarifas públicas de Square Appointments en España (squareup.com), consultadas en noviembre de 2026. Pueden cambiar: compruébalas antes de decidir.',
    bullets: [
      { titulo: 'Especializado en peluquería y estética', texto: 'Fichas de color con oxidante, gramos, tonos y tiempos de exposición.' },
      { titulo: 'Tiempos de reposo químico nativos', texto: 'La agenda de Mecha permite meter cortes rápidos mientras un tinte actúa, para aprovechar el sillón.' },
      { titulo: 'Libro de tickets inalterable (RD 1007/2023)', texto: 'Tickets encadenados con SHA-256 y numeración correlativa; el envío a la AEAT y el QR de cotejo están en desarrollo.' },
      { titulo: 'Fichaje legal inalterable art. 34.9 ET', texto: 'Registro de jornada obligatorio con marca de tiempo del servidor para inspecciones de trabajo, en todos los planes.' },
      { titulo: 'Recepcionista de WhatsApp con IA', texto: 'Atiende y cobra reservas fuera de horario. Es un addon que activas cuando quieras.' }
    ],
    comparativa: [
      { aspecto: 'Cuota mensual', mecha: 'Desde 39 € + IVA por salón', otro: '0, 19 o 49 € + IVA por punto de venta, según plan' },
      { aspecto: 'Tiempos de reposo en la agenda', mecha: 'En todos los planes', otro: 'Tiempo de procesamiento en los planes de 19 y 49 €' },
      { aspecto: 'Registro de horas del equipo', mecha: 'En todos los planes', otro: 'En el plan de 49 €' },
      { aspecto: 'Cobros con tarjeta presente', mecha: 'Tu datáfono, sin recargo de Mecha', otro: '1,25% + 0,05 €' },
      { aspecto: 'Cobros online', mecha: 'Tu pasarela (Stripe o Redsys), sin recargo de Mecha', otro: '1,4% + 0,25 € (tarjetas UE)' }
    ],
    faqs: [
      { q: '¿Por qué elegir Mecha frente a Square si Square tiene versión gratuita?', a: 'Porque Mecha está hecha solo para peluquería: reposos en todos los planes, fichas con fórmulas de color, registro de jornada incluido y asistente de IA por WhatsApp. La versión gratuita de Square no incluye el tiempo de procesamiento ni el registro de horas.' }
    ]
  }
];
