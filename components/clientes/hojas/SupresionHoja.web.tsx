// Suprimir los datos de una clienta (RGPD, art. 17). Es lo mas serio que se puede hacer en una
// ficha: antes estaba escondido dentro de Editar > Eliminar, junto a un boton que hacia otra cosa.
// Aqui se explica que se borra y que se queda, y hay que escribir su nombre para hacerlo.
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { normalizarTexto } from '@/lib/clientes/busqueda';
import { Banda, Boton, Campo, Hoja } from '../kit.web';
import { voz } from '@/lib/negocio/voz';

type Respuesta = {
  ok: boolean; error?: string; fotos_paths?: string[]; pdf_paths?: string[];
  fichas_color_borradas?: number; notas_internas_borradas?: number; citas_limpiadas?: number;
};

export function SupresionHoja({ clienteId, nombre, onCerrar, onExportar, puedeExportar, onHecho }: {
  clienteId: string; nombre: string; onCerrar: () => void; onExportar: () => void; puedeExportar: boolean; onHecho: () => void;
}) {
  const [escrito, setEscrito] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState<Respuesta | null>(null);
  const [archivosPendientes, setArchivosPendientes] = useState(false);

  const palabra = nombre.trim().split(/\s+/)[0];
  const coincide = normalizarTexto(escrito) === normalizarTexto(palabra);

  async function suprimir() {
    setTrabajando(true);
    setError('');
    try {
      const { data, error: e } = await supabase.rpc('anonimizar_cliente', { p_cliente_id: clienteId });
      const r = data as Respuesta | null;
      if (e) throw e;
      if (!r?.ok) { setError(r?.error || 'No se han podido suprimir sus datos.'); return; }
      // La BD ya no tiene sus datos. Los ficheros se borran aparte, y si falla hay que decirlo: una
      // foto olvidada en el bucket es un dato personal que se ha dicho que ya no existe.
      const borrados = await Promise.all([
        r.fotos_paths?.length ? supabase.storage.from('cliente-fotos').remove(r.fotos_paths) : Promise.resolve({ error: null }),
        r.pdf_paths?.length ? supabase.storage.from('presupuestos').remove(r.pdf_paths) : Promise.resolve({ error: null }),
      ]);
      setArchivosPendientes(borrados.some((b) => b.error));
      setHecho(r);
    } catch (e) {
      setError(mensajeDeError(e, 'No se han podido suprimir sus datos.'));
    } finally {
      setTrabajando(false);
    }
  }

  if (hecho) {
    return (
      <Hoja titulo="Datos suprimidos" onCerrar={onHecho} pie={<Boton tipo="primario" onClick={onHecho}>Hecho</Boton>}>
        <Banda tipo="bien">Sus datos personales ya no están en Mecha.</Banda>
        <p className="mc-segundo" style={{ marginTop: 14 }}>
          Se han borrado {hecho.fichas_color_borradas ?? 0} fórmulas de color, {hecho.notas_internas_borradas ?? 0} notas internas y {hecho.fotos_paths?.length ?? 0} fotos.
          Se ha limpiado el texto de {hecho.citas_limpiadas ?? 0} citas.
        </p>
        {archivosPendientes ? (
          <div style={{ marginTop: 14 }}><Banda tipo="aviso">Algún fichero no se ha podido borrar. Avísanos para quitarlo a mano.</Banda></div>
        ) : null}
      </Hoja>
    );
  }

  return (
    <Hoja
      titulo={`Suprimir los datos de ${nombre}`}
      onCerrar={onCerrar}
      bloqueada={trabajando}
      pie={(
        <>
          <Boton tipo="texto" onClick={onCerrar}>Cancelar</Boton>
          <Boton tipo="peligro" onClick={() => void suprimir()} disabled={!coincide || trabajando}>{trabajando ? 'Suprimiendo…' : 'Suprimir para siempre'}</Boton>
        </>
      )}
    >
      <p>{voz('Hazlo solo si la clienta te lo pide. No se puede deshacer.', 'Hazlo solo si el cliente te lo pide. No se puede deshacer.')}</p>

      <h3 style={{ marginTop: 20, fontSize: 15, fontWeight: 600 }}>Se borra</h3>
      <p className="mc-segundo" style={{ marginTop: 4 }}>
        Su nombre, teléfono, correo y cumpleaños. Alergias, notas, fórmulas de color y pruebas de alergia.
        Fotos, consentimientos, conversaciones y campañas recibidas.
      </p>

      <h3 style={{ marginTop: 16, fontSize: 15, fontWeight: 600 }}>Se queda, sin su nombre</h3>
      <p className="mc-segundo" style={{ marginTop: 4 }}>
        Sus citas y cobros, porque la ley obliga a conservar los registros fiscales. Aparecerán como «Cliente anonimizado».
        La puntuación de sus reseñas se mantiene, sin autor ni comentario.
      </p>

      {puedeExportar ? (
        <p style={{ marginTop: 16 }}>
          <button type="button" className="mc-enlace" style={{ fontSize: 15, color: 'var(--m-acento)' }} onClick={onExportar}>Descargar antes una copia de sus datos</button>
        </p>
      ) : null}

      <Campo etiqueta={`Para confirmar, escribe «${palabra}»`}>
        <input className="mc-entrada" value={escrito} onChange={(e) => setEscrito(e.target.value)} autoComplete="off" />
      </Campo>
      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}
