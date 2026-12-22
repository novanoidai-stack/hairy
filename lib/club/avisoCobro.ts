// Un cobro se abre o se termina. La hoja de cobrar se cierra en cuanto cobra (el siguiente queda a un toque),
// asi que lo que ha ganado esa persona lo ensena otro, components/club/CobroHecho, que vive en el marco del
// programa y se entera por aqui.
export interface CobroHecho {
  ids: string[];
  /** Vales que no se han podido marcar como entregados. El cobro si esta hecho. */
  fallos: string[];
}

const HECHO = 'mecha-cobro-hecho';
const ABIERTO = 'mecha-cobro-abierto';

export const avisarCobroAbierto = () => { window.dispatchEvent(new CustomEvent(ABIERTO)); };
export const avisarCobroHecho = (c: CobroHecho) => { window.dispatchEvent(new CustomEvent(HECHO, { detail: c })); };

export function escucharCobros(o: { abierto: () => void; hecho: (c: CobroHecho) => void }): () => void {
  const hecho = (e: Event) => o.hecho((e as CustomEvent<CobroHecho>).detail);
  window.addEventListener(ABIERTO, o.abierto);
  window.addEventListener(HECHO, hecho);
  return () => {
    window.removeEventListener(ABIERTO, o.abierto);
    window.removeEventListener(HECHO, hecho);
  };
}
