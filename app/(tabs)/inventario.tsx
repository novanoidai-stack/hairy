import { withPlanGate } from '@/components/PlanGateOverlay';
import { View } from 'react-native';

// Placeholder nativo requerido por expo-router: la pantalla real de Inventario
// vive en inventario.web.tsx (solo web por ahora).
function InventarioScreen() {
  return <View />;
}

export default withPlanGate(InventarioScreen, 'inventario');
