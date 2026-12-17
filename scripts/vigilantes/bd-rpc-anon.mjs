// Puente a vigilancia_bd_superficie_anon(): lo que un anonimo puede ejecutar.
//
// POR QUE EXISTE (6 nov 2026)
// exige_mi_negocio deja pasar el uid nulo a proposito, y su comentario juraba que
// ninguna funcion que lo usa estaba concedida a anon. Catorce lo estaban: con la clave
// publishable, sin cuenta, se podia reescribir la config fiscal de cualquier salon.
// Ademas habia 196 SECURITY DEFINER abiertas y 19 tablas con USING (true). La auditoria
// lo dio por bueno porque contaba el guard como control. La regla ya no vive en un
// comentario: la lista blanca esta en la propia funcion de BD y salirse bloquea.

import { hallazgo } from './nucleo.mjs';
import { hayCredencial, llamarRpc, sinCredencial } from './bd-comun.mjs';

/** Convierte las filas de la RPC en hallazgos. Pura, para poder probarla sin red. */
export function aHallazgos(filas) {
  if (!Array.isArray(filas)) {
    throw new Error(
      `vigilancia_bd_superficie_anon() no ha devuelto una lista: ${JSON.stringify(filas).slice(0, 300)}`,
    );
  }
  return filas.map((f) =>
    hallazgo({
      clave: `bd-rpc-anon/${f.tipo}:${f.funcion}`,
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
    return [sinCredencial('bd-rpc-anon/sin-credencial', 'seguridad', 'El vigilante de superficie anonima')];
  }
  return aHallazgos(await llamarRpc('vigilancia_bd_superficie_anon'));
}

export default {
  nombre: 'bd-rpc-anon',
  ambito: 'seguridad',
  descripcion:
    'Lo ejecutable sin cuenta: lista blanca de RPC publicas, guard de uid nulo y politicas USING (true)',
  necesitaRed: true,
  ejecutar,
};
