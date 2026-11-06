// Preguntas ya escritas para el asistente. Salen como filas en "Busca o pide algo", primero las de
// la pantalla en la que se esta, y se buscan como cualquier otra cosa.

export interface PromptBiblioteca {
  id: string;
  icono: string;
  label: string;      // Nombre corto para el chip
  prompt: string;     // Mensaje completo enviado al chat
  descripcion: string; // Explicación corta
  categoria: 'agenda' | 'clientes' | 'gestion' | 'marketing' | 'general';
  paginas?: string[]; // Rutas asociadas (normalizadas, ej: '/agenda', '/clientes')
  soloGestor?: boolean;
}

export const BIBLIOTECA_PROMPTS: PromptBiblioteca[] = [
  // AGENDA Y TURNOS
  {
    id: 'opt-agenda',
    icono: '📅',
    label: 'Optimizar agenda',
    prompt: 'Analiza mi agenda de hoy y proponme sugerencias para compactar los huecos y evitar retrasos.',
    descripcion: 'Busca huecos muertos y solapes en la agenda diaria.',
    categoria: 'agenda',
    paginas: ['/', '/agenda', '/mi-jornada'],
  },
  {
    id: 'buscar-retrasos',
    icono: '🕒',
    label: 'Verificar retrasos de hoy',
    prompt: '¿Hay retrasos previstos en la agenda de hoy? Analiza las citas y sugiéreme estrategias para mitigarlos.',
    descripcion: 'Analiza si alguna cita va a provocar retrasos en cascada.',
    categoria: 'agenda',
    paginas: ['/', '/agenda', '/mi-jornada'],
  },
  {
    id: 'citas-sin-confirmar',
    icono: '🔔',
    label: 'Citas sin confirmar (48h)',
    prompt: 'Dime qué próximas citas (próximas 48h) están todavía sin confirmar por parte del cliente y redacta un recordatorio.',
    descripcion: 'Identifica citas sin confirmar y genera un mensaje amable.',
    categoria: 'agenda',
    paginas: ['/', '/agenda', '/bandeja'],
  },
  {
    id: 'resumen-dia',
    icono: '📋',
    label: 'Resumen de mi jornada',
    prompt: 'Hazme un resumen completo de la jornada de hoy: citas agendadas, horas ocupadas e ingresos estimados.',
    descripcion: 'Una visión general de tu agenda y facturación para hoy.',
    categoria: 'agenda',
    paginas: ['/', '/agenda', '/mi-jornada'],
  },

  // CLIENTES Y CAMPAÑAS
  {
    id: 'clientes-fuga',
    icono: '🏃',
    label: 'Clientes a recuperar',
    prompt: 'Muéstrame los clientes que están en riesgo alto de fuga (que llevan tiempo sin venir) y cómo recuperarlos.',
    descripcion: 'Identifica clientes inactivos para reconectar con ellos.',
    categoria: 'clientes',
    paginas: ['/clientes', '/campanas'],
  },
  {
    id: 'analizar-reseñas',
    icono: '⭐',
    label: 'Analizar reseñas del mes',
    prompt: 'Analiza las reseñas y valoraciones de los clientes de este mes. Dime cuáles son los temas más repetidos.',
    descripcion: 'Agrupa el feedback de los clientes para ver qué mejorar.',
    categoria: 'clientes',
    paginas: ['/resenas', '/informes'],
  },
  {
    id: 'crear-campaña',
    icono: '📢',
    label: 'Diseñar campaña WhatsApp',
    prompt: 'Ayúdame a diseñar una campaña para clientes que no han venido en los últimos 90 días, sugiriendo un descuento.',
    descripcion: 'Crea una campaña segmentada y redacta el mensaje de WhatsApp.',
    categoria: 'marketing',
    paginas: ['/campanas', '/clientes'],
    soloGestor: true,
  },
  {
    id: 'upsell-sugerencia',
    icono: '🧴',
    label: 'Qué producto ofrecer',
    prompt: 'Recomiéndame productos de reventa para complementar un servicio de corte o color y cómo ofrecérselo al cliente.',
    descripcion: 'Asesoramiento de productos para aumentar el ticket medio.',
    categoria: 'marketing',
    paginas: ['/caja', '/inventario', '/clientes'],
  },

  // CAJA Y GESTIÓN
  {
    id: 'cierre-caja',
    icono: '💰',
    label: 'Revisar caja de hoy',
    prompt: 'Hazme un resumen del estado de la caja de hoy: total cobrado, métodos de pago y si hay descuadres o citas pendientes de cobro.',
    descripcion: 'Verifica los ingresos cobrados y los pendientes de hoy.',
    categoria: 'gestion',
    paginas: ['/caja', '/informes'],
    soloGestor: true,
  },
  {
    id: 'comparar-semanas',
    icono: '📈',
    label: 'Facturación vs semana anterior',
    prompt: 'Compara la facturación de esta semana con la semana anterior. Dime la evolución en ingresos y número de citas.',
    descripcion: 'Análisis comparativo financiero de tu negocio.',
    categoria: 'gestion',
    paginas: ['/caja', '/informes'],
    soloGestor: true,
  },
  {
    id: 'stock-bajo',
    icono: '📦',
    label: 'Auditar stock bajo',
    prompt: 'Dime qué productos de inventario están por debajo de su stock mínimo de seguridad y propón un pedido de reposición.',
    descripcion: 'Audita los niveles de stock para evitar roturas.',
    categoria: 'gestion',
    paginas: ['/inventario', '/configuracion'],
    soloGestor: true,
  },
  {
    id: 'rendimiento-equipo',
    icono: '👥',
    label: 'Rendimiento de profesionales',
    prompt: 'Compara la ocupación and facturación de los miembros del equipo en lo que va de mes.',
    descripcion: 'Verifica quién tiene mayor ocupación y ventas.',
    categoria: 'gestion',
    paginas: ['/equipo', '/informes'],
    soloGestor: true,
  },

  // GENERAL Y CONFIGURACIÓN
  {
    id: 'crear-presupuesto',
    icono: '📄',
    label: 'Redactar presupuesto',
    prompt: 'Ayúdame a redactar un presupuesto detallado para un servicio de boda: peinado novia, maquillaje y prueba.',
    descripcion: 'Genera borradores estructurados en un clic.',
    categoria: 'general',
    paginas: ['/presupuestos'],
  },
    {
    id: 'que-puedes-hacer',
    icono: '✨',
    label: '¿Qué sabes hacer?',
    prompt: 'Cuéntame detalladamente qué puedes hacer y en qué pantallas me puedes ayudar con inteligencia artificial.',
    descripcion: 'Lo que puedes pedir y en qué pantallas.',
    categoria: 'general',
  },
];

// ---------------------------------------------------------------------------
// Prompt de IA POR PAGINA (rework KISS, Titular -> Visual -> Accion).
// El contrato de FORMATO duro (titular + bloque visual + accion de 1 clic) vive
// en el system prompt del edge (buildSystemPrompt, turno de LECTURA). Aqui solo
// se arma la INTENCION concreta de la pagina: su objetivo y, si la tiene, la
// accion de 1 clic que se espera al final. Funcion pura (comentarios en espanol).
// ---------------------------------------------------------------------------
export interface PromptPaginaCfg {
  pagina: string;        // nombre legible de la pantalla (p.ej. 'clientes', 'informes')
  objetivo: string;      // que debe analizar/hacer Chispa en esa pantalla
  accionEsperada?: string; // accion de 1 clic sugerida al cierre (p.ej. 'recuperar', 'responder')
}

export function buildPromptPagina(cfg: PromptPaginaCfg): string {
  const partes: string[] = [
    `Estas en la pantalla "${cfg.pagina}" del software del salon. ${cfg.objetivo}`,
    'Responde con un TITULAR de una frase (dato clave en negrita) y el MEJOR bloque visual con cifras reales; nada de muros de texto.',
  ];
  if (cfg.accionEsperada) {
    partes.push(`Cierra ofreciendo, si procede, una accion de 1 clic: ${cfg.accionEsperada}.`);
  }
  return partes.join(' ');
}

// Normaliza el pathname eliminando prefijos de tabs y parámetros para un matching exacto
export function normalizarPathname(pathname: string): string {
  if (!pathname) return '/';
  let clean = pathname.split('?')[0].split('#')[0];
  clean = clean.replace(/^\/\(tabs\)/, '');
  if (clean === '') return '/';
  return clean;
}
