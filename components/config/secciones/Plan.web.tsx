// El plan del salon. Toda la logica vive en SeccionSuscripcion; aqui solo se marca lo que enfoca el
// recorrido guiado cuando habla de «tu plan y tu facturacion».
import { SeccionSuscripcion } from '@/components/config/SeccionSuscripcion.web';
import { useAjustes } from '@/components/config/AjustesContexto.web';

export function SeccionPlan() {
  const { userId, perfil } = useAjustes();
  return (
    <div data-demo-config="cuenta" data-ajuste="suscripcion">
      <SeccionSuscripcion userId={userId} role={perfil.role || ''} />
    </div>
  );
}
