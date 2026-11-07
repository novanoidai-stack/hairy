// Sustituido por Inicio (components/inicio). Sigue existiendo solo porque
// AgendaCalendar.web.tsx lo importa y ese fichero es del frente Agenda: cuando quite el
// import, este fichero se borra. Quien tiene que ver la puesta en marcha lo decide ahora
// GuardaInicio, antes de llegar a la agenda.
export default function AsistentePuestaEnMarcha(_props: {
  isMobile: boolean;
  negocioId: string;
  nombre: string;
  nombreSalon: string;
  trialEndsAt: string | null;
  onCerrar: (abrirChecklist: boolean) => void;
}) {
  return null;
}
