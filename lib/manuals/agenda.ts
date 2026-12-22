import type { ManualContent } from './types';
import { local } from '../negocio/local';

export const manualAgenda: ManualContent = {
  pageKey: 'agenda',
  tituloPagina: 'Agenda',
  avisoTexto: 'Aquí gestionas las citas del día: crealas, edítalas, cóbralas y controla avisos y lista de espera.',
  secciones: [
    {
      titulo: 'Crear una cita',
      texto: 'Pulsa "Nueva cita" arriba a la derecha (en móvil, "Cita"), o haz clic en un hueco vacío de la rejilla y elige "Una cita". La hora y el profesional se rellenan automáticamente; elige servicio y cliente para confirmarla.',
      captura: '/manuals/agenda/nueva-cita.png',
    },
    {
      titulo: 'Bloquear un hueco',
      texto: 'Haz clic en un hueco de la agenda y elige "Bloquear el hueco". Selecciona descanso, ausencia, reunión, formación o vacaciones, la duración y una nota si la necesitas. El bloqueo queda asignado al profesional y la hora del hueco elegido.',
    },
    {
      titulo: 'Cambiar de vista',
      texto: 'Los botones "Dia", "Semana" y "Mes", junto a la fecha de la agenda, cambian el rango que se muestra. La vista de día es la que usarás la mayor parte del tiempo; al lado tienes "Hoy" para volver de un salto.',
      captura: '/manuals/agenda/vistas.png',
      highlight: { top: '14.9%', left: '45.9%', width: '13.7%', height: '4.8%' },
    },
    {
      titulo: 'Editar, cobrar o cancelar una cita',
      texto: 'Haz clic sobre cualquier cita de la rejilla para abrir su ficha: desde ahí puedes cambiar la hora y el servicio, cobrarla, marcar "No se presentó" o cancelarla. Las citas se dan por completadas solas al terminar, salvo que actives el cierre manual en Configuración.',
    },
    {
      titulo: 'Mover citas y reorganizar el día',
      texto: 'Arrastra una cita para cambiarla de hora o de profesional. Si el día se tuerce, el botón de organizar (junto a "Hoy") propone cómo recolocar retrasos, solapes y huecos, y "Cerrar salon" gestiona de golpe un cierre imprevisto.',
    },
    {
      titulo: 'El panel de Avisos',
      texto: local('El icono de campana, arriba a la derecha, agrupa citas sin confirmar en las próximas 48h, el progreso de puesta en marcha del salón y otros avisos operativos del día.'),
      captura: '/manuals/agenda/avisos.png',
      highlight: { top: '7.2%', left: '50%', width: '2.8%', height: '4.8%' },
    },
    {
      titulo: 'Lista de espera',
      texto: 'El botón "Lista de espera", arriba junto a la campana de avisos, muestra de un vistazo quién espera un hueco; desde ahí abres la página completa de Lista de espera.',
      captura: '/manuals/agenda/lista-espera.png',
    },
  ],
};
