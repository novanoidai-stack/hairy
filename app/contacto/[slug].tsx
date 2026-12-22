import { View, Text } from 'react-native';
import { local } from '@/lib/negocio/local';

// Stub nativo: "Contactar con el salon" es una pagina web publica (se comparte
// como enlace). El bundler web usa [slug].web.tsx.
export default function ContactoPublicoScreen() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f7f0e8', padding: 24 }}>
      <Text style={{ fontSize: 15, color: '#1D1D1F', textAlign: 'center' }}>
        {local('Abre este enlace desde un navegador para contactar con el salón.')}
      </Text>
    </View>
  );
}
