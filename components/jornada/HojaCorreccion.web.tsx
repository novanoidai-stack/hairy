// Pedir una correccion del registro de jornada. Es la unica forma de cambiar un asiento: el
// original no se borra, queda anulado y a la vista, y el nuevo apunta a el. Hace falta la
// conformidad de las dos partes (art. 34.9 ET), y eso lo impone el servidor, no esta hoja.
import './registro.css';
import { useState } from 'react';
import { format } from 'date-fns';
import { Area, Boton, Campo, Entrada, Hoja, Segmento, Selector } from '@/components/numeros/kit.web';
import { mensajeDeError } from '@/lib/errores';
import { MARCA_LABEL, solicitarCorreccion, type AsientoJornada, type TipoMarca } from '@/lib/jornada';

export function HojaCorreccion({ asiento, profesionales, profesionalPorDefecto, zona, inicial, onCerrar, onHecho }: {
  asiento?: AsientoJornada;
  profesionales?: Array<{ id: string; nombre: string }>;
  profesionalPorDefecto?: string | null;
  zona: string;
  /** Lo que ya se sabe: la salida que falta de un dia concreto, por ejemplo. */
  inicial?: { tipo?: TipoMarca; fecha?: string; hora?: string; motivo?: string };
  onCerrar: () => void;
  onHecho: (mensaje: string) => void | Promise<void>;
}) {
  const editando = !!asiento;
  const [accion, setAccion] = useState<'corregir' | 'anular'>('corregir');
  const [tipo, setTipo] = useState<TipoMarca>(asiento?.tipo ?? inicial?.tipo ?? 'entrada');
  // date-fns y no toISOString: en Espana, de madrugada, eso da el dia anterior.
  const [fecha, setFecha] = useState(() => asiento?.dia ?? inicial?.fecha ?? format(new Date(), 'yyyy-MM-dd'));
  const [hora, setHora] = useState(() => (asiento?.hora ?? inicial?.hora ?? '09:00').slice(0, 5));
  const [profId, setProfId] = useState<string>(profesionalPorDefecto ?? '');
  const [motivo, setMotivo] = useState(inicial?.motivo ?? '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const eligePersona = !editando && !!profesionales && profesionales.length > 0;
  const conHora = !editando || accion === 'corregir';

  const enviar = async () => {
    setError(null);
    if (motivo.trim().length < 5) { setError('Explica el motivo, con cinco letras como mínimo.'); return; }
    if (eligePersona && !profId) { setError('Elige a la persona.'); return; }
    if (conHora && (!fecha || !hora)) { setError('Indica la fecha y la hora.'); return; }
    setGuardando(true);
    try {
      const tipoSolicitud = editando ? accion : 'anadir';
      // Hora local del navegador: quien la teclea la da en la hora del centro, que es en la que trabaja.
      const marcadoAt = tipoSolicitud === 'anular' ? null : new Date(`${fecha}T${hora}:00`).toISOString();
      const r = await solicitarCorreccion({
        tipoSolicitud,
        motivo: motivo.trim(),
        fichajeId: asiento?.id ?? null,
        profesionalId: asiento?.profesional_id ?? (profId || null),
        tipo: tipoSolicitud === 'anular' ? null : tipo,
        marcadoAt,
      });
      if (r.ok === false) { setError(r.error || 'No se ha podido enviar la solicitud.'); return; }
      await onHecho(r.mensaje || 'Solicitud enviada.');
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja
      titulo={editando ? 'Corregir un fichaje' : 'Falta un fichaje'}
      detalle="El asiento original no se borra: queda anulado y a la vista, y el nuevo apunta a él. El cambio necesita la conformidad de las dos partes y se guarda con tu nombre y el motivo."
      onCerrar={onCerrar}
      pie={<Boton tipo="principal" ancho disabled={guardando} onClick={enviar}>{guardando ? 'Enviando…' : 'Enviar solicitud'}</Boton>}
    >
      {editando ? (
        <div style={{ marginBottom: 14 }}>
          <Segmento
            ancho alto etiqueta="Qué quieres hacer"
            valor={accion}
            onCambio={setAccion}
            opciones={[{ valor: 'corregir', etiqueta: 'Cambiar la hora' }, { valor: 'anular', etiqueta: 'Anular la marca' }]}
          />
        </div>
      ) : null}

      {eligePersona ? (
        <Campo etiqueta="Persona trabajadora">
          <Selector value={profId} onChange={(e) => setProfId(e.target.value)}>
            <option value="">Elige a la persona</option>
            {profesionales?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </Selector>
        </Campo>
      ) : null}

      {conHora ? (
        <>
          <Campo etiqueta="Tipo de marca">
            <Selector value={tipo} onChange={(e) => setTipo(e.target.value as TipoMarca)}>
              {(Object.keys(MARCA_LABEL) as TipoMarca[]).map((t) => <option key={t} value={t}>{MARCA_LABEL[t]}</option>)}
            </Selector>
          </Campo>
          <div className="n-rejilla-2">
            <Campo etiqueta="Fecha">
              <Entrada type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </Campo>
            <Campo etiqueta={`Hora real (${zona})`}>
              <Entrada type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
            </Campo>
          </div>
        </>
      ) : null}

      <Campo etiqueta="Motivo" ayuda="Es obligatorio y queda escrito en el registro." error={error}>
        <Area
          value={motivo} rows={3} onChange={(e) => setMotivo(e.target.value)}
          placeholder="Me fui a las 20:00 y olvidé fichar la salida."
        />
      </Campo>
    </Hoja>
  );
}
