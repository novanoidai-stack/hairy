// Las marcas que se pasan entre Inicio, su guarda y la lista. Aparte para que los dos
// ultimos, que se montan en cada carga, no arrastren la pantalla entera.
export const SESION_LISTO = 'mecha-inicio-listo';
export const SESION_LUEGO = 'mecha-inicio-luego';
// Venia por el enlace de la red a domicilio: al acabar se le lleva alli, no a la agenda.
export const SESION_RED = 'mecha-inicio-red';
export const ABRIR_LISTA_EVENT = 'mecha-inicio-lista';

export function abrirListaInicio() {
  window.dispatchEvent(new CustomEvent(ABRIR_LISTA_EVENT));
}
