// Todo lo que Inicio necesita del mundo. La pantalla solo habla con esto, y hay dos
// implementaciones: la real (puertoReal.ts) y la simulada (puertoSimulado.ts), que deja
// recorrer el flujo entero en local sin crear cuentas ni tocar produccion.

import type { EscrituraInicio } from './guardar';
import type { Borrador, LecturaDocumento, PropuestaTiempos, ServicioBorrador, SugerenciaSalon } from './tipos';

export interface PuertoInicio extends EscrituraInicio {
  modo: 'real' | 'simulado';
  buscarSalon(texto: string): Promise<SugerenciaSalon[]>;
  // La intencion solo orienta a la vista previa: la edge saca todo lo que encuentra.
  leerDocumento(archivo: File, intencion?: 'carta' | 'clientas'): Promise<LecturaDocumento>;
  // Propuestas de tiempos de la IA para lo leido. Sin red o sin respuesta devuelve
  // lista vacia y se queda lo que ya se habia propuesto: nunca bloquea.
  afinarReposos(servicios: ServicioBorrador[]): Promise<PropuestaTiempos[]>;
  // Copia del borrador en el servidor, para seguir en otro dispositivo.
  guardarProgreso(b: Borrador): Promise<void>;
  // Cierra Inicio para siempre. No se llama al pulsar «Seguir luego».
  terminar(): Promise<void>;
  marcarEnlaceCompartido(): Promise<void>;
  cerrarLista(): Promise<void>;
}

export interface CargaInicio {
  negocioId: string;
  // Con quien se esta hablando: solo el nombre de pila, para el saludo.
  nombrePila: string;
  borrador: Borrador;
  // Ya habia contestado algo: no es la primera vez.
  vuelve: boolean;
  // Ya estan en el salon aunque el borrador no las lleve.
  privacidadPendiente: boolean;
}
