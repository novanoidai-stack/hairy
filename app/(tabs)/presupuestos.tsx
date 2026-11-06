import { withPlanGate } from '@/components/PlanGateOverlay';
import { View, Text } from 'react-native';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';

function PresupuestosScreen() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f6f1ea', padding: 20 }}>
      <Text style={{ fontSize: 16, color: '#1c1814', textAlign: 'center', fontWeight: 'bold', marginBottom: 8 }}>
        Presupuestos
      </Text>
      <Text style={{ fontSize: 14, color: '#5c5249', textAlign: 'center' }}>
        Los presupuestos no están disponibles en la app nativa todavía. Por favor, usa la versión web.
      </Text>
    </View>
  );
}

export default withPlanGate(withClientDataGate(PresupuestosScreen, 'Presupuestos'), 'presupuestos');
