import { View } from 'react-native';
import { TText } from '@/components/ui/TText';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';

// Lista de espera: v1 es web. En nativo, placeholder (web-first).
function ListaEsperaNative() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', padding: 24 }}>
      <TText style={{ fontSize: 16, fontWeight: '700', color: '#1D1D1F', marginBottom: 6 }}>Lista de espera</TText>
      <TText style={{ fontSize: 14, color: '#6E6E73', textAlign: 'center' }}>
        Disponible en la version web del software.
      </TText>
    </View>
  );
}

export default withClientDataGate(ListaEsperaNative, 'Lista de espera');
