// Inicio solo existe en web. En nativo, esta ruta lleva a la agenda.
import { Redirect } from 'expo-router';

export default function InicioRuta() {
  return <Redirect href="/(tabs)" />;
}
