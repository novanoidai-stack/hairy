import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { TText } from '@/components/ui/TText';

// Pagina publica de resena: v1 es web. Placeholder en nativo (web-first).
export default function ResenaNative() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', padding: 24 }}>
      <TText style={{ fontSize: 16, fontWeight: '700', color: '#1D1D1F', marginBottom: 6 }}>Valoraciones</TText>
      <TText style={{ fontSize: 14, color: '#6E6E73', textAlign: 'center' }}>
        Abre el enlace de valoracion ({String(slug)}) desde el navegador.
      </TText>
    </View>
  );
}
