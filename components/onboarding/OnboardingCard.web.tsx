// Sustituida por la lista de lo que falta (components/inicio/ListaInicio.web.tsx). Sigue
// aqui porque AgendaCalendar.web.tsx la importa: se borra cuando el frente Agenda quite
// el import.
export function OnboardingCard(_props: {
  coreCompletados: number;
  coreTotal: number;
  coreDone: boolean;
  completados?: number;
  total?: number;
  isMobile: boolean;
  onOpen: () => void;
  onHide: () => void;
  onAbrirChispa?: () => void;
}) {
  return null;
}
