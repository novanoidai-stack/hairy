import type { ManualContent } from './types';
import { voz } from '../negocio/voz';
import { local } from '../negocio/local';

export const manualConfiguracion: ManualContent = {
  pageKey: 'configuracion',
  tituloPagina: 'Ajustes',
  avisoTexto: local('Aquí decides cómo funciona tu salón. Busca lo que quieras o entra en uno de los seis grupos.'),
  secciones: [
    {
      titulo: 'Cómo se organiza',
      texto: local('Una sola página con un buscador y seis grupos: Tu salón, Agenda y servicios, Reservas y pagos, Mensajes, Equipo y accesos, y Tu cuenta. El buscador entiende frases: escribe «quiero cobrar señal» y te lleva al ajuste. Cada fila explica para qué sirve.'),
    },
    {
      titulo: 'Guardar cambios',
      texto: 'Se guarda solo. Al tocar algo aparece «Guardado» abajo. Si algo no se ha podido guardar, ahí mismo sale «Reintentar». Solo piden pulsar un botón los datos fiscales, las pasarelas de cobro y tu contraseña.',
    },
    {
      titulo: local('Tu salón'),
      texto: voz(local('En «Datos del salón» están el nombre, la dirección, el contacto, la zona horaria, tu logo y tu color: se escriben una vez y llegan a tu portal y a lo que reciben tus clientas. En «Horario y festivos» defines cuándo abre el local. El horario de cada persona se pone en su ficha, en Equipo.'), local('En «Datos del salón» están el nombre, la dirección, el contacto, la zona horaria, tu logo y tu color: se escriben una vez y llegan a tu portal y a lo que reciben tus clientes. En «Horario y festivos» defines cuándo abre el local. El horario de cada persona se pone en su ficha, en Equipo.')),
    },
    {
      titulo: 'Agenda y servicios',
      texto: 'Da de alta cada servicio con su precio y su tiempo. Elige a una persona en la lista para ajustar lo suyo sin tocar el catálogo. En «Agenda» decides qué pasa con dos citas a la vez, los retrasos y los reposos.',
    },
    {
      titulo: 'Reservas y pagos',
      texto: 'En «Portal de reservas» están tu enlace y tu QR, con cuánta antelación se reserva y si las reservas entran confirmadas o pendientes de revisar. En «Señal y fianza» decides cuánto se pide por adelantado y a quién. Sin conectar una pasarela en «Cobros online» no se puede cobrar online.',
    },
    {
      titulo: 'Mensajes',
      texto: voz('En «Avisos a clientas» eliges qué WhatsApp se envían y a qué hora no molestar. La lista de espera, las reseñas y la fidelización también están en este grupo.', 'En «Avisos a clientes» eliges qué WhatsApp se envían y a qué hora no molestar. La lista de espera, las reseñas y la fidelización también están en este grupo.'),
    },
    {
      titulo: 'Equipo y accesos',
      texto: 'En «Accesos y roles» invitas a tu equipo y decides qué ve cada persona. En «Comisiones» pones el porcentaje general y el de cada persona. En «Jornada y fichajes» decides si recordar o exigir fichar: la ley obliga a registrar la jornada, no a bloquear la aplicación.',
    },
    {
      titulo: 'Asistente',
      texto: 'Si tienes contratado el asistente, en Agenda y servicios › Asistente lo enciendes, eliges si te da el resumen al entrar y si tu equipo puede pedirle cambios.',
    },
  ],
};
