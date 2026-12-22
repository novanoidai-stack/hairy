// Las alergias de una clienta. Un toque por cada alergia frecuente del salon, o texto libre.
import { useState } from 'react';
import { mensajeDeError } from '@/lib/errores';
import { guardarCliente } from '@/lib/datos/cartera';
import { anadirAlergiaAlCatalogo } from '@/lib/datos/fichaCliente';
import { Boton, Campo, Hoja, useTostada } from '../kit.web';
import { local } from '@/lib/negocio/local';

export function AlergiasHoja({ clienteId, nombre, alergias, catalogo, negocioId, onCerrar }: {
  clienteId: string; nombre: string; alergias: string; catalogo: string[]; negocioId: string; onCerrar: () => void;
}) {
  const [texto, setTexto] = useState(alergias.trim());
  const [otra, setOtra] = useState('');
  const [alCatalogo, setAlCatalogo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const avisar = useTostada();

  const terminos = texto.split(/[,\n]/).map((t) => t.trim()).filter(Boolean);
  const tiene = (t: string) => terminos.some((x) => x.toLowerCase() === t.toLowerCase());
  const alternar = (t: string) => setTexto(tiene(t) ? terminos.filter((x) => x.toLowerCase() !== t.toLowerCase()).join(', ') : [...terminos, t].join(', '));

  async function guardar() {
    setGuardando(true);
    setError('');
    try {
      const extra = otra.trim();
      const final = extra && !tiene(extra) ? [...terminos, extra].join(', ') : terminos.join(', ') || texto.trim();
      await guardarCliente(clienteId, { alergias: final || null });
      if (extra && alCatalogo) await anadirAlergiaAlCatalogo(negocioId, extra);
      avisar({ texto: 'Alergias guardadas' });
      onCerrar();
    } catch (e) {
      setError(mensajeDeError(e, 'No se han podido guardar.'));
      setGuardando(false);
    }
  }

  return (
    <Hoja
      titulo="Alergias"
      subtitulo={nombre}
      onCerrar={onCerrar}
      bloqueada={guardando}
      pie={(
        <>
          <Boton tipo="texto" onClick={onCerrar}>Cancelar</Boton>
          <Boton tipo="primario" onClick={() => void guardar()} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Boton>
        </>
      )}
    >
      {catalogo.length > 0 ? (
        <div className="mc-campo">
          <span className="mc-etiqueta">{local('Las más frecuentes en tu salón')}</span>
          <div className="mc-opciones" role="group" aria-label="Alergias frecuentes">
            {catalogo.map((a) => <button key={a} type="button" className="mc-opcion" aria-pressed={tiene(a)} onClick={() => alternar(a)}>{a}</button>)}
          </div>
        </div>
      ) : null}
      <Campo etiqueta="Las suyas">
        <textarea className="mc-entrada" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Parafenilendiamina, amoniaco, fragancias, látex…" />
      </Campo>
      <Campo etiqueta="Añadir otra">
        <input className="mc-entrada" value={otra} onChange={(e) => setOtra(e.target.value)} />
      </Campo>
      {otra.trim() ? (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13, color: 'var(--m-tinta-2)' }}>
          <input type="checkbox" checked={alCatalogo} onChange={(e) => setAlCatalogo(e.target.checked)} />
          {local('Guardarla también en las frecuentes del salón')}
        </label>
      ) : null}
      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}
