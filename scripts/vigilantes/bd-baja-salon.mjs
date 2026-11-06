// Puente a vigilancia_bd_baja_salon(): nada escapa de la baja ni de la supresion.
//
// POR QUE EXISTE (6 nov 2026)
// La politica de privacidad prometia un borrado en cascada que no existia: dar de baja a un
// salon dejaba clientas, fotos y conversaciones huerfanas, y anonimizar_cliente se dejaba
// pruebas de alergia y conversaciones. Se arreglo con una clasificacion de todas las tablas,
// pero una lista escrita a mano envejece el dia que alguien crea la siguiente tabla. Este
// vigilante bloquea si una tabla con negocio_id no esta clasificada, y avisa si tras una baja
// quedan ficheros en Storage o si vence el plazo de conservacion.

import { hallazgo } from './nucleo.mjs';
import { hayCredencial, llamarRpc, sinCredencial } from './bd-comun.mjs';

/** Convierte las filas de la RPC en hallazgos. Pura, para poder probarla sin red. */
export function aHallazgos(filas) {
  if (!Array.isArray(filas)) {
    throw new Error(
      `vigilancia_bd_baja_salon() no ha devuelto una lista: ${JSON.stringify(filas).slice(0, 300)}`,
    );
  }
  return filas.map((f) =>
    hallazgo({
      clave: `bd-baja-salon/${f.tipo}:${f.funcion}`,
      nivel: f.nivel || 'bloqueante',
      ambito: f.ambito || 'seguridad',
      titulo: f.titulo,
      detalle: f.detalle,
      fichero: 'base de datos',
    }),
  );
}

async function ejecutar() {
  if (!hayCredencial()) {
    return [sinCredencial('bd-baja-salon/sin-credencial', 'seguridad', 'El vigilante de la baja de salon')];
  }
  return aHallazgos(await llamarRpc('vigilancia_bd_baja_salon'));
}

export default {
  nombre: 'bd-baja-salon',
  ambito: 'seguridad',
  descripcion:
    'Toda tabla con negocio_id esta clasificada para la baja, la supresion toca todo lo que cuelga de clientes y no queda nada pendiente',
  necesitaRed: true,
  ejecutar,
};
