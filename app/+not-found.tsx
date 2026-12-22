// Una direccion que no existe: un enlace viejo o una letra de mas. Sin esto Expo ensena una pantalla suya,
// en ingles y en negro, y quien la ve cree que se ha roto el programa.
import { Redirect } from 'expo-router';

export default function NoEncontrada() {
  return <Redirect href="/" />;
}
