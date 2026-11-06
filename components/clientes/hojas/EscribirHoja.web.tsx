// Escribir a una clienta. Se abre WhatsApp con el texto preparado y lo envia una persona: no sale
// nada que nadie haya leido, y funciona hoy sin depender de plantillas de Meta. Al abrirlo queda
// apuntado, para que esa clienta salga de la cola y no reciba dos mensajes.
import { useEffect, useMemo, useState } from 'react';
import { mensajeDeError } from '@/lib/errores';
import { enlaceWhatsapp, huecoTexto, textoMensaje, TIPOS_MENSAJE, type TipoMensaje } from '@/lib/clientes/mensajes';
import { telefonoLegible } from '@/lib/clientes/telefono';
import { registrarContacto, type Contacto } from '@/lib/datos/contactos';
import { useHueco, useSlugPortal } from '@/lib/datos/huecos';
import { useQueryClient } from '@tanstack/react-query';
import { Boton, Campo, Hoja, useTostada } from '../kit.web';

export interface PropuestaEscribir {
  clienteId: string;
  nombre: string;
  telefono: string | null;
  email?: string | null;
  tipo: TipoMensaje;
  servicio?: string | null;
  profesional?: string | null;
  /** Para buscarle un hueco si se elige ofrecerlo. */
  servicioId?: string | null;
  profesionalId?: string | null;
  hueco?: { inicio: string; profesional?: string | null } | null;
  recompensa?: string | null;
}

export function EscribirHoja({ propuesta, salon, negocioId, onCerrar }: {
  propuesta: PropuestaEscribir; salon: string | null; negocioId: string; onCerrar: () => void;
}) {
  const [tipo, setTipo] = useState<TipoMensaje>(propuesta.tipo);
  const slug = useSlugPortal(negocioId);
  const buscado = useHueco(tipo === 'hueco' && !propuesta.hueco ? slug.data : null, negocioId, propuesta.servicioId ?? null, propuesta.profesionalId ?? null);
  const hueco = propuesta.hueco ?? (buscado.data ? { inicio: buscado.data.slot, profesional: buscado.data.profesional_nombre } : null);
  const datos = useMemo(() => ({
    nombre: propuesta.nombre,
    salon,
    servicio: propuesta.servicio,
    profesional: hueco?.profesional ?? propuesta.profesional,
    hueco: hueco ? huecoTexto(hueco.inicio, new Date()) : null,
    recompensa: propuesta.recompensa,
  }), [propuesta, salon, hueco?.inicio, hueco?.profesional]);
  const [texto, setTexto] = useState(() => textoMensaje(propuesta.tipo, datos));
  const [error, setError] = useState('');
  const avisar = useTostada();
  const qc = useQueryClient();

  useEffect(() => { setTexto(textoMensaje(tipo, datos)); }, [tipo, datos]);

  const enlace = enlaceWhatsapp(propuesta.telefono, texto);
  const motivo: Contacto['motivo'] = tipo === 'libre' ? 'otro' : tipo;

  async function apuntar(canal: Contacto['canal']) {
    try {
      await registrarContacto(negocioId, { clienteId: propuesta.clienteId, motivo, canal, nota: texto });
      await qc.invalidateQueries({ queryKey: ['cliente_contactos', negocioId] });
      avisar({ texto: 'Apuntado. No volverá a salir en unos días.' });
      onCerrar();
    } catch (e) {
      setError(mensajeDeError(e, 'Se ha abierto, pero no se ha podido apuntar.'));
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      avisar({ texto: 'Texto copiado' });
    } catch {
      setError('Tu navegador no deja copiar. Selecciona el texto a mano.');
    }
  }

  return (
    <Hoja
      titulo={`Escribir a ${propuesta.nombre.split(' ')[0]}`}
      subtitulo={telefonoLegible(propuesta.telefono) || 'Sin teléfono'}
      onCerrar={onCerrar}
      pie={(
        <>
          <Boton tipo="texto" className="mc-empuja" onClick={() => void copiar()}>Copiar</Boton>
          {enlace ? (
            <a className="mc-btn mc-btn-primario" href={enlace} target="_blank" rel="noreferrer" onClick={() => { void apuntar('whatsapp'); }}>Abrir WhatsApp</a>
          ) : propuesta.email ? (
            <a className="mc-btn mc-btn-primario" href={`mailto:${propuesta.email}?body=${encodeURIComponent(texto)}`} onClick={() => { void apuntar('email'); }}>Abrir correo</a>
          ) : (
            <Boton tipo="primario" disabled>Sin teléfono ni correo</Boton>
          )}
        </>
      )}
    >
      <div className="mc-campo">
        <div className="mc-opciones" role="group" aria-label="Tipo de mensaje">
          {TIPOS_MENSAJE.map((t) => <button key={t.id} type="button" className="mc-opcion" aria-pressed={tipo === t.id} onClick={() => setTipo(t.id)}>{t.etiqueta}</button>)}
        </div>
      </div>
      <Campo etiqueta="Mensaje" ayuda="Se abre WhatsApp con este texto. Lo envías tú.">
        <textarea className="mc-entrada" rows={7} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </Campo>
      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}
