// Consentimientos y derechos de la clienta. Exportar y suprimir estan a la vista, no escondidos: son
// derechos que hay que poder atender en el mostrador. Cada consentimiento es una fila nueva en un
// registro, y si no se guarda el interruptor vuelve a su sitio y se dice: esto es RGPD.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { useConsentimientos, type ClienteCompleto } from '@/lib/datos/fichaCliente';
import { Boton, Interruptor, Seccion, useTostada } from '../kit.web';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

export const TIPOS_CONSENTIMIENTO = [
  { id: 'tratamiento_datos', etiqueta: 'Guardar sus datos' },
  { id: 'ficha_tecnica', etiqueta: 'Guardar su ficha técnica y alergias' },
  { id: 'comunicaciones_comerciales', etiqueta: 'Enviarle ofertas' },
  { id: 'imagen', etiqueta: 'Hacerle fotos' },
  { id: 'uso_promocional_imagen', etiqueta: 'Publicar sus fotos' },
];

/** Descarga un JSON con todo lo que el salon tiene de ella (art. 20). */
export async function exportarDatosCliente(id: string, nombre: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('exportar_datos_cliente', { p_cliente_id: id });
  const r = data as ({ ok: boolean; error?: string } & Record<string, unknown>) | null;
  if (error || !r?.ok) return error ? mensajeDeError(error, 'No se han podido exportar sus datos.') : r?.error || 'No se han podido exportar sus datos.';
  const url = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  const nombreFichero = nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || voz('clienta', 'cliente');
  a.download = `datos-${nombreFichero}-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return null;
}

export function SeccionPrivacidad({ negocioId, cliente, puedeExportar, puedeSuprimir, onSuprimir }: {
  negocioId: string; cliente: ClienteCompleto; puedeExportar: boolean; puedeSuprimir: boolean; onSuprimir: () => void;
}) {
  const consent = useConsentimientos(negocioId, cliente.id);
  const qc = useQueryClient();
  const avisar = useTostada();
  const [ia, setIa] = useState(cliente.consiente_ia !== false);
  const [ocupado, setOcupado] = useState(false);
  const [exportando, setExportando] = useState(false);

  async function cambiar(tipo: string, activo: boolean) {
    setOcupado(true);
    const ahora = new Date().toISOString();
    try {
      const { error } = await supabase.from('consentimientos_cliente').insert({
        negocio_id: negocioId, cliente_id: cliente.id, tipo, aceptado: !activo, revocado: activo,
        revocado_at: activo ? ahora : null, metodo_obtencion: 'app', fecha: ahora,
      });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ['consentimientos_cliente', negocioId, cliente.id] });
    } catch (e) {
      avisar({ texto: mensajeDeError(e, 'No se ha podido guardar el consentimiento.') });
    } finally {
      setOcupado(false);
    }
  }

  async function cambiarIa() {
    const nuevo = !ia;
    setIa(nuevo);
    const { error } = await supabase.rpc('actualizar_consentimiento_ia', { p_cliente_id: cliente.id, p_consentimiento: nuevo, p_origen: 'staff' });
    if (error) { setIa(!nuevo); avisar({ texto: mensajeDeError(error, 'No se ha podido guardar el consentimiento.') }); }
  }

  async function exportar() {
    setExportando(true);
    const fallo = await exportarDatosCliente(cliente.id, cliente.nombre);
    setExportando(false);
    avisar({ texto: fallo ?? 'Copia descargada' });
  }

  return (
    <Seccion id="ficha-privacidad" titulo="Privacidad">
      {TIPOS_CONSENTIMIENTO.map((t) => {
        const fila = consent.data?.get(t.id);
        const activo = !!fila?.aceptado && !fila?.revocado;
        return (
          <div key={t.id} className="mc-fila" style={{ alignItems: 'center' }}>
            <span className="mc-fila-valor">{t.etiqueta}{fila ? <small>{activo ? 'Desde' : 'Retirado'} el {new Date(fila.fecha).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}</small> : null}</span>
            <Interruptor activo={activo} etiqueta={t.etiqueta} disabled={ocupado || consent.isLoading} onCambio={() => void cambiar(t.id, activo)} />
          </div>
        );
      })}
      <div className="mc-fila" style={{ alignItems: 'center' }}>
        <span className="mc-fila-valor">Usar sus datos en el asistente<small>Las alergias y datos de salud nunca se envían.</small></span>
        <Interruptor activo={ia} etiqueta="Usar sus datos en el asistente" onCambio={() => void cambiarIa()} />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        {puedeExportar ? <Boton pequeno onClick={() => void exportar()} disabled={exportando}>{exportando ? 'Preparando…' : 'Exportar sus datos'}</Boton> : null}
        {puedeSuprimir ? <Boton pequeno tipo="peligro-texto" onClick={onSuprimir}>Suprimir sus datos</Boton> : null}
      </div>
      {!puedeExportar || !puedeSuprimir ? <p className="mc-segundo" style={{ fontSize: 13, marginTop: 8 }}>{puedeSuprimir ? local('Exportar sus datos es cosa de la propiedad del salón.') : local('Exportar y suprimir sus datos es cosa de la dirección del salón.')}</p> : null}
    </Seccion>
  );
}
