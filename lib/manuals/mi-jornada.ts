import type { ManualContent } from './types';
import { local } from '../negocio/local';

export const manualMiJornada: ManualContent = {
  pageKey: 'mi-jornada',
  tituloPagina: 'Mi jornada',
  avisoTexto: 'Aquí fichas con un gesto y ves tu semana, tus citas de hoy, lo que has generado y tus fichajes.',
  secciones: [
    {
      titulo: 'Fichar',
      texto: 'El botón grande dice lo que va a pasar: "Empezar jornada", "Pausa", "Volver" o "Terminar jornada". Al lado tienes la hora y lo que llevas trabajado hoy. Antes de empezar puedes elegir "Presencial" o "Remoto". La hora la pone el servidor, no tu dispositivo, y debajo queda cada marca del día.',
    },
    {
      titulo: 'Si olvidaste fichar la salida',
      texto: 'Si una jornada de otro día sigue abierta, te lo decimos antes de pulsar. "Poner la hora de salida" pide la corrección con la hora real. "Empezar jornada" la cierra con la hora de ahora y te abre la corrección para que pongas la de verdad: hasta que se autorice, ese día saldrá con demasiadas horas.',
    },
    {
      titulo: 'Mi semana y mis citas de hoy',
      texto: local('"Mi semana" enseña tus horas día a día contra la jornada de referencia del salón. "Mis citas de hoy" lista tus citas, y al tocar una abres su fórmula de color. Si hay un hueco que puedas aprovechar, incluido el reposo de un tinte, aparece debajo.'),
    },
    {
      titulo: 'Lo que he generado',
      texto: local('Lo cobrado, las citas completadas y tus horas, por "Hoy", "Semana" o "Mes". Las propinas van aparte. La comisión es la misma cifra que ve la dirección y sale sobre la base sin IVA. Los importes y la comisión solo se ven si el salón lo ha activado, aunque tengas tu porcentaje en la ficha. Tus objetivos, si los hay, van siempre por mes.'),
    },
    {
      titulo: 'Mis fichajes',
      texto: 'Tu control horario mes a mes: entrada, salida, pausas y total de cada día. Puedes descargarlo cuando quieras en PDF o en CSV; es tu copia y no necesitas pedírsela a nadie. Los fichajes no se pueden editar ni borrar y se conservan cuatro años, como exige el registro de jornada (art. 34.9 del Estatuto de los Trabajadores).',
    },
    {
      titulo: 'Si falta o sobra un fichaje',
      texto: 'Toca el día y pide la corrección, o usa "Falta un fichaje" si no llegaste a marcar nada, y explica el motivo. La corrección no cambia el asiento original: lo anula y crea uno nuevo, y necesita el visto bueno de la empresa y el tuyo. Todo queda registrado con nombre, fecha y motivo, y si alguien no está de acuerdo la discrepancia también se guarda.',
    },
    {
      titulo: 'Ausencias y cambios de turno',
      texto: '"Pedir ausencia" deja la solicitud pendiente de aprobación en Bandeja y bloquea esas fechas en la agenda; mientras esté pendiente puedes retirarla. "Pedir cambio" propone un cambio de turno: lo aprueba primero tu compañero y después el responsable. La gestión completa está en Equipo.',
    },
    {
      titulo: 'Analizar mi día',
      texto: 'Abajo del todo, "Analizar mi día" revisa tus citas de hoy y te señala huecos aprovechables.',
    },
    {
      titulo: 'Si no ves tus datos',
      texto: 'Si tu cuenta todavía no está vinculada a una ficha de profesional no puedes fichar ni ver citas, cobros o rendimiento. Pídele al propietario que te vincule desde Equipo.',
    },
  ],
};
