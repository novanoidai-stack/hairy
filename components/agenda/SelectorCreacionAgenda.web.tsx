// Antes aqui se preguntaba «¿qué pones aquí?» entre el hueco y el formulario: un clic
// de peaje en la accion mas repetida del producto. Ahora el compositor abre directo en
// una cita y el bloqueo es su otra pestaña, asi que esto solo da paso. Se conservan
// nombre y props porque la agenda lo invoca asi.
import { useEffect } from 'react';

export function SelectorCreacionAgenda({
  abierto,
  onElegirCita,
}: {
  abierto: boolean;
  /** "HH:MM" del hueco pulsado. */
  hora?: string;
  profesionalId?: string;
  profesionalNombre?: string;
  fecha?: Date;
  negocioId?: string;
  onCerrar?: () => void;
  onElegirCita: () => void;
  onBloqueoCreado?: () => void;
}) {
  useEffect(() => {
    if (abierto) onElegirCita();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);
  return null;
}
