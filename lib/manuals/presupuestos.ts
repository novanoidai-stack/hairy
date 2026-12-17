import type { ManualContent } from './types';
import { voz } from '../negocio/voz';

export const manualPresupuestos: ManualContent = {
  pageKey: 'presupuestos',
  tituloPagina: 'Presupuestos',
  avisoTexto: 'Aquí ves qué hay que hacer con cada presupuesto: enviarlo, darle cita o cobrarlo.',
  secciones: [
    {
      titulo: 'Crear un presupuesto',
      texto: voz('Pulsa "Nuevo presupuesto". Escríbelo en una frase ("María, balayage y corte de puntas") y pulsa "Rellenar", o hazlo a mano: quién, qué y cuánto. Busca la clienta por nombre o teléfono y añade servicios, conceptos guardados o líneas libres. Nada se guarda hasta que pulses "Guardar".', 'Pulsa "Nuevo presupuesto". Escríbelo en una frase ("María, balayage y corte de puntas") y pulsa "Rellenar", o hazlo a mano: quién, qué y cuánto. Busca el cliente por nombre o teléfono y añade servicios, conceptos guardados o líneas libres. Nada se guarda hasta que pulses "Guardar".'),
    },
    {
      titulo: voz('Enviarlo a la clienta', 'Enviarlo al cliente'),
      texto: voz('Al abrir uno, el botón principal lo manda por correo con el PDF. Si solo tienes su teléfono, abre WhatsApp con el mensaje y el enlace ya escritos: el envío lo haces tú desde WhatsApp. También puedes copiar el enlace. Con cualquiera de las tres formas, la clienta puede abrirlo y aceptarlo desde el móvil.', 'Al abrir uno, el botón principal lo manda por correo con el PDF. Si solo tienes su teléfono, abre WhatsApp con el mensaje y el enlace ya escritos: el envío lo haces tú desde WhatsApp. También puedes copiar el enlace. Con cualquiera de las tres formas, el cliente puede abrirlo y aceptarlo desde el móvil.'),
    },
    {
      titulo: 'Qué hay que hacer con cada uno',
      texto: 'La lista se ordena por lo que toca: por cobrar, sin cita, sin respuesta, por enviar, esperando y caducados. Arriba ves cuánto dinero hay abierto, cuánto aceptado sin cobrar y qué porcentaje se acepta. Los enviados pasan a "Sin respuesta" a los tres días del último envío, y a "Caducados" cuando pasa su fecha de validez.',
    },
    {
      titulo: 'Si te contesta sin pasar por el enlace',
      texto: 'Si te dice que sí o que no en persona o por teléfono, márcalo en "Más acciones". Si te escribe desde su enlace, la fila avisa y puedes contestarle en la bandeja.',
    },
    {
      titulo: 'De aceptado a cobrado',
      texto: voz('Con un presupuesto aceptado, "Convertir en cita" abre la cita con la clienta ya puesta y la deja enlazada. Después, "Cobrar" lo cobra aquí mismo; también aparece en Caja. Si prefieres no darle cita, en "Más acciones" tienes "Cobrar sin cita". Cobrar el presupuesto marca también su cita como cobrada.', 'Con un presupuesto aceptado, "Convertir en cita" abre la cita con el cliente ya puesto y la deja enlazada. Después, "Cobrar" lo cobra aquí mismo; también aparece en Caja. Si prefieres no darle cita, en "Más acciones" tienes "Cobrar sin cita". Cobrar el presupuesto marca también su cita como cobrada.'),
    },
    {
      titulo: 'Cambiar uno ya enviado o aceptado',
      texto: voz('Puedes editarlo: la clienta verá los cambios en su enlace. Si cambias el importe de uno aceptado, vuelve a "Por enviar" y tendrá que aceptarlo de nuevo. Editarlo no cambia su validez salvo que tú la cambies.', 'Puedes editarlo: el cliente verá los cambios en su enlace. Si cambias el importe de uno aceptado, vuelve a "Por enviar" y tendrá que aceptarlo de nuevo. Editarlo no cambia su validez salvo que tú la cambies.'),
    },
  ],
};
