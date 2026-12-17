import { View, Text } from 'react-native';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';

function BandejaScreen() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', padding: 20 }}>
      <Text style={{ fontSize: 16, color: '#1D1D1F', textAlign: 'center', fontWeight: 'bold', marginBottom: 8 }}>
        Bandeja
      </Text>
      <Text style={{ fontSize: 14, color: '#6E6E73', textAlign: 'center' }}>
        La bandeja de mensajes no está disponible en la app nativa todavía. Por favor, usa la versión web.
      </Text>
    </View>
  );
}

export default withClientDataGate(BandejaScreen, 'Bandeja de mensajes');
