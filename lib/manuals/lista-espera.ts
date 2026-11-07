import type { ManualContent } from './types';

export const manualListaEspera: ManualContent = {
  pageKey: 'lista-espera',
  tituloPagina: 'Lista de espera',
  avisoTexto: 'Apunta aquí a quien quiere un hueco lleno y avísale en cuanto se libere uno.',
  secciones: [
    {
      titulo: 'Añadir a alguien',
      texto: 'Pulsa "Añadir a la lista": busca al cliente por nombre o teléfono (o escribe uno nuevo), y opcionalmente indica servicio, profesional preferido y franja horaria.',
      captura: '/manuals/lista-espera/lista.png',
      highlight: { top: '14%', left: '78%', width: '13%', height: '6%' },
    },
    {
      titulo: 'Avisar cuando hay hueco',
      texto: '"WhatsApp" (solo aparece si guardaste su número) abre la conversación con esa persona. En los tres puntos, "Marcar avisada" apunta que ya la has contactado. Desde el ordenador, "Agendar" abre la agenda con sus datos ya rellenos para darle el hueco de un clic.',
    },
    {
      titulo: 'Marcar como resuelta',
      texto: 'Cuando consigue su cita, abre los tres puntos y pulsa "Marcar resuelta": deja de contar como activa y la fila queda atenuada, sin perder el historial (la sigues viendo con el chip "Todas").',
    },
    {
      titulo: 'Quitar de la lista',
      texto: '"Quitar de la lista", en los tres puntos, la borra para siempre y te pide confirmación antes. Si solo quieres dejar constancia de que ya está atendida, usa "Marcar resuelta" en su lugar.',
    },
    {
      titulo: 'Filtrar la lista',
      texto: 'Los chips de arriba ("Activas", "Esperando", "Avisadas", "Todas") acotan qué personas ves según su estado, con el número de cada grupo entre paréntesis.',
    },
  ],
};
