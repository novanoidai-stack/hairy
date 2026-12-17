import type { ManualContent } from './types';
import { voz } from '../negocio/voz';

export const manualBandeja: ManualContent = {
  pageKey: 'bandeja',
  tituloPagina: 'Mensajes',
  avisoTexto: 'Aquí llegan los mensajes de tu página de contacto y las respuestas a tus presupuestos.',
  secciones: [
    {
      titulo: 'Leer y contestar',
      texto: 'Pulsa un mensaje para abrir el hilo. Un punto marca lo que aún no has leído. Contesta por correo o, si tienes su teléfono, por WhatsApp. Lo que escribes se guarda solo en este navegador hasta que lo envías.',
    },
    {
      titulo: 'Ayuda para contestar',
      texto: '«Sugerir respuesta» te escribe un borrador a partir del hilo. «Preparar cita» y «Preparar presupuesto» convierten la conversación en una cita o un presupuesto, que confirmas tú.',
    },
    {
      titulo: 'Resolver',
      texto: voz('Cuando ya no haya nada que hacer, pulsa «Resolver» y saldrá de «Abiertas». El mismo botón pasa a ser «Reabrir». Si la clienta vuelve a escribir, reaparece en «Abiertas» sin que hagas nada.', 'Cuando ya no haya nada que hacer, pulsa «Resolver» y saldrá de «Abiertas». El mismo botón pasa a ser «Reabrir». Si el cliente vuelve a escribir, reaparece en «Abiertas» sin que hagas nada.'),
    },
    {
      titulo: 'Ausencias del equipo',
      texto: 'Las peticiones de días libres de tu equipo se aprueban o rechazan en «Ausencias del equipo».',
    },
  ],
};
