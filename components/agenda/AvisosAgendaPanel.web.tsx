// EL AVISO FUERTE DE LA AGENDA (peticiones 1 y 7 de Jose, 6 sep 2026).
//
// Hasta ahora, citar fuera de horario, encima de una ausencia o pisando a otra
// clienta era IMPOSIBLE: el formulario cortaba con un `return` y la base de
// datos remataba con un 23P01. Un salon real necesita poder saltarselo -- la
// clienta de siempre que aparece a deshora, el hueco que se dobla porque el
// tinte de la otra esta en reposo.
//
// Jose lo pidio con estas palabras: "queremos evitar solapamientos, pero si
// ellos por lo que sea quieren un solapamiento, debemos de dejarles, pero con un
// aviso bien claro y fuerte".
//
// DONDE ESTA LA FRICCION, que es lo unico que hace que un aviso sirva:
//   * El boton grande y relleno es CANCELAR. Seguir adelante es el secundario,
//     en rojo y con borde. Pulsar sin leer cancela, que es el fallo seguro.
//   * Los motivos se listan TODOS de golpe. Encadenar cuatro dialogos seguidos
//     es la forma mas rapida de que se acepten sin mirar.
//   * No es un `confirm()` del navegador: esos se descartan con Enter sin leer,
//     y ademas el vigilante de silencios los caza como fallo del sistema.
//
// Vive aparte porque lo usan el inspector y el compositor. Tenerlo dos veces seria
// justo el invariante repartido del que avisa la decision 10 del CLAUDE.md: el dia
// que cambie el texto o la friccion, cambiaria en uno solo.
//
// Lo que el salon no permite por su ajuste `solapamiento` llega en `rechazos`: se
// explica igual, pero sin la salida de seguir adelante.

import { Boton } from './cita/controles.web';
import { local } from '@/lib/negocio/local';

export function AvisosAgendaPanel({
  avisos,
  rechazos,
  onCancelar,
  onForzar,
  etiquetaForzar = 'Crear igualmente',
}: {
  /** Motivos por los que esto pisa la agenda. Vacio o null = no se pinta nada. */
  avisos: string[] | null;
  /** Lo que el salon no permite: no hay forma de seguir. */
  rechazos?: string[] | null;
  /** Volver al formulario sin guardar. Es la accion por defecto. */
  onCancelar: () => void;
  /** Guardar aceptando los avisos. */
  onForzar: () => void;
  /** "Crear igualmente" al dar de alta, "Guardar igualmente" al editar. */
  etiquetaForzar?: string;
}) {
  const noPermitido = rechazos ?? [];
  const lista = [...noPermitido, ...(avisos ?? [])];
  if (lista.length === 0) return null;

  return (
    <div className="ci-puerta" role="alert">
      <p className="ci-puerta-titulo">
        {noPermitido.length > 0
          ? local('Tu salón no permite esta hora')
          : lista.length === 1
            ? 'Esto pisa la agenda'
            : `Esto pisa la agenda (${lista.length} avisos)`}
      </p>
      <ul>
        {lista.map((a) => <li key={a}>{a}</li>)}
      </ul>
      <Boton variante="principal" autoFocus onClick={onCancelar}>Volver y cambiarlo</Boton>
      {noPermitido.length === 0 && (
        <button type="button" className="ci-forzar" onClick={onForzar}>{etiquetaForzar}</button>
      )}
    </div>
  );
}
