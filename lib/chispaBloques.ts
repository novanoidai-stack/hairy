// Protocolo de "bloques tipados" de Chispa (la capa de IA transversal de Mecha).
//
// El edge (supabase/functions/agenda-asistente) devuelve una lista de bloques
// tipados en vez de texto plano. El renderer unico (components/chispa/
// BloqueRenderer.web.tsx) mapea cada tipo a un componente reutilizando lo que
// ya existe. El union type se deja EXTENSIBLE a proposito: 'lista_clientes',
// etc. pueden llegar en sesiones posteriores del plan de IA
// (informes/PLAN-IA-CHISPA.md) sin romper este contrato.
//
// PR-12: las escrituras nunca las ejecuta el LLM. El bloque 'accion' es una
// PROPUESTA que el profesional confirma; la ejecucion vive en lib/agendaOps.ts.

import type { AccionPropuesta } from '@/lib/agendaOps';

// Allowlist de rutas para los bloques 'enlace'. El LLM no inventa rutas: elige
// una CLAVE de este mapa y el edge la valida contra el antes de emitir el
// bloque. Asi un enlace nunca navega a una ruta inexistente. Deben coincidir
// con las rutas reales de app/(tabs).
export const CHISPA_RUTAS: Record<string, { ruta: string; label: string }> = {
  agenda: { ruta: '/(tabs)', label: 'Ir a la agenda' },
  clientes: { ruta: '/(tabs)/clientes', label: 'Ver clientes' },
  caja: { ruta: '/(tabs)/caja', label: 'Ir a Caja' },
  informes: { ruta: '/(tabs)/informes', label: 'Ver informes' },
  equipo: { ruta: '/(tabs)/equipo', label: 'Ir a Equipo' },
  configuracion: { ruta: '/(tabs)/configuracion', label: 'Abrir Configuracion' },
  'lista-espera': { ruta: '/(tabs)/lista-espera', label: 'Ver lista de espera' },
  presupuestos: { ruta: '/(tabs)/presupuestos', label: 'Ver presupuestos' },
  resenas: { ruta: '/(tabs)/resenas', label: 'Ver resenas' },
  bandeja: { ruta: '/(tabs)/bandeja', label: 'Abrir bandeja' },
  inventario: { ruta: '/(tabs)/inventario', label: 'Ver inventario' },
  'mi-jornada': { ruta: '/(tabs)/mi-jornada', label: 'Ver Mi Jornada' },
  campanas: { ruta: '/(tabs)/campanas', label: 'Ir a Campanas' },
};

export type ChispaRutaKey = keyof typeof CHISPA_RUTAS;

// Evento DOM global para abrir Chispa en modo "config guiada" (Sesion 2 V2)
// desde fuera del panel (p.ej. el boton "Poner en marcha tu salon" de Avisos,
// que vive en components/agenda/AgendaCalendar.web.tsx). Mismo patron ya usado
// en app/_layout.tsx para el puente de navegacion de la demo (window.dispatchEvent
// + addEventListener), sin acoplar ese componente al panel de Chispa.
export const CHISPA_CONFIG_GUIADA_EVENT = 'mecha-chispa-config-guiada';

// Evento DOM global para que el chat de Chispa abra el panel determinista
// "Organizar mi agenda" (con VARIAS estrategias visuales por problema, ver
// components/agenda/OrganizarAgendaPanel.web.tsx) en vez de pedirle al LLM una
// propuesta unica en texto. Solo tiene efecto si la Agenda esta montada (es
// quien tiene los datos de citas): AgendaCalendar marca su disponibilidad en
// CHISPA_ORGANIZAR_DISPONIBLE y escucha este evento. Si no, el chat cae al LLM.
export const CHISPA_ORGANIZAR_EVENT = 'mecha-chispa-organizar-agenda';
export const CHISPA_ORGANIZAR_FLAG = '__mechaOrganizarDisponible';

// Voz manos libres (palabra de activacion "Hola Mecha"): CHISPA_WAKE_EVENT lo
// dispara useChispaWakeWord.web.ts al detectar la frase (con el comando restante
// en detail.comando si venia en la misma frase); ChispaPanel.web.tsx lo escucha
// para abrirse y empezar a escuchar. CHISPA_WAKEWORD_TOGGLE_EVENT sincroniza el
// toggle de Ajustes > Asistente (secciones/Asistente.web.tsx) con la instancia real del hook
// (montada en ChispaPanel), que vive en otro punto del arbol y no comparte
// estado de React: sin este evento, activar/desactivar en Configuracion no
// tendria efecto hasta recargar la pagina.
export const CHISPA_WAKE_EVENT = 'mecha-chispa-wake';
export const CHISPA_WAKEWORD_TOGGLE_EVENT = 'mecha-chispa-wakeword-toggle';

// Evento DOM global para abrir Chispa con una pregunta YA escrita en otra
// pantalla (p.ej. el buscador "Pregunta a Chispa" de Ayuda) y enviarla en el
// acto, en vez de que el usuario tenga que reescribirla dentro del panel.
// Mismo patron que CHISPA_WAKE_EVENT pero sin las senales de sesion de voz.
export const CHISPA_ASK_EVENT = 'mecha-chispa-ask';

// Bloque tipado. Union EXTENSIBLE: anadir nuevos tipos aqui + su caso en
// BloqueRenderer, sin tocar el resto del flujo.
// Unidad de un valor numerico de 'grafica'/'comparativa': determina formato y color.
export type ChispaUnidad = 'eur' | 'citas' | 'pct';

// Tipo de campo de un bloque 'formulario'. Determina que control se renderiza
// (ver CampoControl en BloqueRenderer.web.tsx).
export type CampoFormularioTipo = 'texto' | 'numero' | 'euro' | 'tel' | 'hora' | 'fecha' | 'select';

export interface CampoFormulario {
  key: string;
  label: string;
  tipo: CampoFormularioTipo;
  // Solo si tipo === 'select'.
  opciones?: { valor: string; label: string }[];
  // Valor por el que el LLM puede pre-rellenar el campo (el usuario lo puede editar).
  valor?: string | number;
  requerido?: boolean;
}

export type Bloque =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'enlace'; ruta: string; label: string; descripcion?: string }
  | { tipo: 'accion'; accion: AccionPropuesta }
  // Serie temporal calculada server-side (nunca inventada por el LLM). 'fecha'
  // viaja como YYYY-MM-DD (cruza el limite JSON del edge).
  | { tipo: 'grafica'; titulo: string; unidad: ChispaUnidad; serie: { fecha: string; valor: number }[] }
  // Dos cifras reales (periodo actual vs anterior equivalente) calculadas server-side.
  | {
      tipo: 'comparativa';
      titulo: string;
      unidad: ChispaUnidad;
      actual: { label: string; valor: number };
      anterior: { label: string; valor: number };
    }
  // Bloques de ENTRADA (Sesion 1 del plan V2): recogen datos sin que el usuario
  // tenga que escribirlos en texto libre. Al enviar/elegir, el panel llama a
  // onRespuestaInteractiva(bloque, payload) y lo convierte en el siguiente turno.
  // 'formulario': payload = Record<clave_del_campo, valor>.
  | { tipo: 'formulario'; id: string; titulo: string; campos: CampoFormulario[]; enviarLabel?: string }
  // 'opciones': payload = string[] (los 'valor' elegidos; un solo elemento si multiple es false/ausente).
  | {
      tipo: 'opciones';
      id: string;
      titulo?: string;
      opciones: { valor: string; label: string; descripcion?: string }[];
      multiple?: boolean;
    }
  // Indicador de paso dentro de un flujo guiado (config guiada, Sesion 2+). No es interactivo.
  | { tipo: 'progreso'; paso: number; total: number; etiqueta?: string }
  // Bloque para busqueda y recuerdo temporal (S11)
  | { tipo: 'timeline'; titulo: string; eventos: { id: string; fecha: string; titulo: string; descripcion: string; icono?: string; color?: string }[] }
  // --- S19: libreria de datos ampliada. Cifras SIEMPRE server-side (nunca las
  // inventa el LLM). El sistema elige el formato segun la pregunta:
  //   cifra suelta -> kpi · reparto por categoria -> barras · listado/historico -> tabla ---
  // KPI: una o varias "tarjetas de cifra" (label + valor real). delta opcional
  // (variacion vs periodo anterior, ya calculada). Ideal para "cuanto/cuantos".
  | {
      tipo: 'kpi';
      titulo?: string;
      tarjetas: {
        label: string;
        valor: number;
        unidad: ChispaUnidad;
        // Variacion ya calculada server-side (porcentaje). Signo => color/icono.
        deltaPct?: number;
        nota?: string;
      }[];
    }
  // BARRAS: reparto de UNA medida entre categorias (ingresos por servicio,
  // citas por profesional...). Un solo tono (magnitud), valores etiquetados.
  | { tipo: 'barras'; titulo: string; unidad: ChispaUnidad; datos: { etiqueta: string; valor: number }[] }
  // TABLA: listado/historico con columnas tipadas. 'unidad' por columna formatea
  // los numeros; 'total' es una fila de cierre opcional (sumatorios).
  | {
      tipo: 'tabla';
      titulo?: string;
      columnas: { key: string; label: string; alinear?: 'izq' | 'der'; unidad?: ChispaUnidad }[];
      filas: Record<string, string | number>[];
      total?: Record<string, string | number>;
    };

export interface ChispaRespuesta {
  bloques: Bloque[];
  // El edge puede devolver ademas un error de nivel superior (auth, etc.).
  error?: string;
}

// Compatibilidad hacia atras: si llega la forma antigua { texto, accion_propuesta }
// (edge no redeplegado o respuesta cacheada), la convierte a bloques. Cualquier
// respuesta ya en formato { bloques } se devuelve tal cual.
export function normalizarRespuesta(data: unknown): Bloque[] {
  if (!data || typeof data !== 'object') return [];
  const d = data as {
    bloques?: unknown;
    texto?: unknown;
    accion_propuesta?: unknown;
  };

  if (Array.isArray(d.bloques)) {
    return d.bloques.filter((b): b is Bloque => !!b && typeof b === 'object' && 'tipo' in b);
  }

  const bloques: Bloque[] = [];
  if (typeof d.texto === 'string' && d.texto.trim()) {
    bloques.push({ tipo: 'texto', texto: d.texto });
  }
  if (d.accion_propuesta && typeof d.accion_propuesta === 'object') {
    bloques.push({ tipo: 'accion', accion: d.accion_propuesta as AccionPropuesta });
  }
  return bloques;
}
