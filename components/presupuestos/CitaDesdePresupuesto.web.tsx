// Convertir un presupuesto en cita con el mismo alta que usa la agenda, sin salir de aqui: asi se
// conserva la regla unica de horarios y solapes, y onSaved trae la cita para enlazarla. Este es el
// unico sitio que conoce NewCitaModal.
import { lazy, Suspense } from 'react';

const NewCitaModal = lazy(() => import('@/components/agenda/modals/NewCitaModal.web'));

export function CitaDesdePresupuesto({ clienteId, servicioId, profesionalId, notas, onCerrar, onCreada }: {
  clienteId: string | null;
  servicioId: string | null;
  profesionalId: string | null;
  notas: string;
  onCerrar: () => void;
  onCreada: (citaId: string) => void;
}) {
  return (
    <Suspense fallback={null}>
      <NewCitaModal
        onClose={onCerrar}
        onSaved={(cita: { id?: string } | null) => { if (cita?.id) onCreada(cita.id); else onCerrar(); }}
        selectedDate={new Date()}
        prefillClienteId={clienteId ?? undefined}
        prefillServicioId={servicioId ?? undefined}
        prefillProf={profesionalId ?? undefined}
        prefillNotas={notas}
      />
    </Suspense>
  );
}
