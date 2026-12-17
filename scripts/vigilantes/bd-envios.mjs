// Puente a vigilancia_bd_envios(): que los WhatsApp salen y que llegan.
//
// POR QUE EXISTE (6 nov 2026)
// Desde el 17 oct no entraban acuses de entrega y nadie lo vio en tres semanas. El panel solo
// miraba cuando se envio por ultima vez, y un latido viejo no distingue "no hay nada que enviar"
// de "esta roto". Este mira si hay cola parada, si faltan acuses y si fallan demasiados envios.

import { hallazgo } from './nucleo.mjs';
import { hayCredencial, llamarRpc, sinCredencial } from './bd-comun.mjs';

/** Convierte las filas de la RPC en hallazgos. Pura, para poder probarla sin red. */
export function aHallazgos(filas) {
  if (!Array.isArray(filas)) {
    throw new Error(
      `vigilancia_bd_envios() no ha devuelto una lista: ${JSON.stringify(filas).slice(0, 300)}`,
    );
  }
  return filas.map((f) =>
    hallazgo({
      clave: `bd-envios/${f.tipo}:${f.funcion}`,
      nivel: f.nivel || 'bloqueante',
      ambito: f.ambito || 'vigilancia',
      titulo: f.titulo,
      detalle: f.detalle,
      fichero: 'base de datos',
    }),
  );
}

async function ejecutar() {
  if (!hayCredencial()) {
    return [sinCredencial('bd-envios/sin-credencial', 'vigilancia', 'El vigilante de envios de WhatsApp')];
  }
  return aHallazgos(await llamarRpc('vigilancia_bd_envios'));
}

export default {
  nombre: 'bd-envios',
  ambito: 'vigilancia',
  descripcion:
    'Los WhatsApp salen, llegan y no fallan: cola parada, envios sin acuse y tasa de fallos',
  necesitaRed: true,
  ejecutar,
};
