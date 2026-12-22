import type { ManualContent } from './types';
import { voz } from '../negocio/voz';
import { local } from '../negocio/local';

export const manualCampanas: ManualContent = {
  pageKey: 'campanas',
  tituloPagina: 'Campañas',
  avisoTexto: voz(local('Aquí preparas mensajes a un grupo de clientas y ves todo lo que ha salido del salón.'), local('Aquí preparas mensajes a un grupo de clientes y ves todo lo que ha salido del salón.')),
  secciones: [
    {
      titulo: 'Qué puedes hacer',
      texto: voz('Cada propuesta dice a cuántas clientas llegaría. «Preparar» rellena el grupo y un mensaje base, que puedes cambiar.', 'Cada propuesta dice a cuántos clientes llegaría. «Preparar» rellena el grupo y un mensaje base, que puedes cambiar.'),
    },
    {
      titulo: 'A quién',
      texto: 'Filtra por días sin venir, visitas, ticket medio o etiqueta. El número de abajo se recalcula solo.',
    },
    {
      titulo: 'Poner en cola',
      texto: voz('«Poner en cola» deja la campaña preparada con sus destinatarias. Desde su detalle puedes ver a quién le llega y, si no quieres esperar, abrir WhatsApp con cada una. Mientras esté en cola se puede cancelar.', '«Poner en cola» deja la campaña preparada con sus destinatarios. Desde su detalle puedes ver a quién le llega y, si no quieres esperar, abrir WhatsApp con cada uno. Mientras esté en cola se puede cancelar.'),
    },
    {
      titulo: local('Lo que ha salido del salón'),
      texto: 'Confirmaciones, recordatorios, peticiones de reseña, señales, campañas y avisos de lista de espera, con su estado. Busca por nombre o teléfono.',
    },
  ],
};
