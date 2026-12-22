import type { ManualContent } from './types';
import { voz } from '../negocio/voz';
import { local } from '../negocio/local';

export const manualResenas: ManualContent = {
  pageKey: 'resenas',
  tituloPagina: 'Reseñas',
  avisoTexto: local('Aquí ves qué dicen de tu salón y a quién conviene contestar.'),
  secciones: [
    {
      titulo: 'De dónde salen',
      texto: voz('Las deja la clienta desde el portal tras su cita o desde el enlace que le llega por WhatsApp.', 'Las deja el cliente desde el portal tras su cita o desde el enlace que le llega por WhatsApp.'),
    },
    {
      titulo: 'Para atender',
      texto: 'Las de 3 estrellas o menos sin contestar salen arriba. «Contestar» prepara una respuesta y abre WhatsApp si tienes su teléfono. Al atenderla sale de esta lista.',
    },
    {
      titulo: 'Filtrar y resumir',
      texto: 'Busca en lo que dicen y filtra por estrellas, fecha o profesional. La media se recalcula con lo que estás viendo. «Resumir lo que dicen» saca los temas que se repiten. «Por categorías» enseña cada puntuación.',
    },
    {
      titulo: 'Portal',
      texto: '«Ocultar del portal» la quita de tu página pública sin borrarla. «Borrar» la elimina para siempre.',
    },
  ],
};
