// Sus datos y preferencias. Bebida, sensibilidad del cuero cabelludo, canal e idioma se guardaban en la
// app nativa pero la web no los enseñaba. Lo de configurar, plegado: se toca pocas veces.
import { useMemo, useState } from 'react';
import { TAG_RESENO_MECHA, TAG_RESENO_SALON, TAGS_RESENA } from '@/lib/constants';
import { mensajeDeError } from '@/lib/errores';
import { telefonoLegible } from '@/lib/clientes/telefono';
import { useTieneClub } from '@/lib/club/useClub';
import { guardarCliente } from '@/lib/datos/cartera';
import { useNiveles, type ClienteCompleto } from '@/lib/datos/fichaCliente';
import { COMO_NOS_CONOCIO } from '../hojas/ClienteHoja.web';
import { Fila, Seccion, useTostada } from '../kit.web';
import { local } from '@/lib/negocio/local';

const CANALES = [{ id: 'whatsapp', etiqueta: 'WhatsApp' }, { id: 'telefono', etiqueta: 'Teléfono' }, { id: 'sms', etiqueta: 'SMS' }, { id: 'email', etiqueta: 'Correo' }];
const SENAL = [
  { id: '', etiqueta: 'Según su historial' }, { id: 'exento', etiqueta: 'No paga señal' }, { id: 'normal', etiqueta: 'La del servicio' },
  { id: 'riesgo', etiqueta: 'Señal aumentada' }, { id: 'alto', etiqueta: 'Paga todo por adelantado' },
];

function cumpleTexto(fecha: string | null) {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(fecha ?? '');
  if (!m) return null;
  return new Date(2024, Number(m[1]) - 1, Number(m[2])).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
}

export function SeccionDatos({ negocioId, cliente, etiquetasSalon, profHabitual, migrada, onEditar }: {
  negocioId: string; cliente: ClienteCompleto; etiquetasSalon: string[]; profHabitual: string | null; migrada: boolean; onEditar: () => void;
}) {
  const avisar = useTostada();
  const niveles = useNiveles(negocioId);
  // Con club de fichas los niveles no se ofrecen. A quien ya le pusieron uno a mano se le sigue viendo.
  const conNiveles = !useTieneClub() || !!cliente.nivel_fidelizacion_override;
  const [nueva, setNueva] = useState('');
  const etiquetas = cliente.etiquetas ?? [];
  const propias = etiquetas.filter((e) => !TAGS_RESENA.includes(e));
  const sugeridas = useMemo(() => etiquetasSalon.filter((e) => !etiquetas.includes(e) && !TAGS_RESENA.includes(e)), [etiquetasSalon, etiquetas]);

  async function cambiar(campos: Record<string, unknown>) {
    try {
      await guardarCliente(cliente.id, campos);
    } catch (e) {
      avisar({ texto: mensajeDeError(e, 'No se ha podido guardar.') });
    }
  }

  const anadir = () => {
    const t = nueva.trim();
    if (!t) return;
    setNueva('');
    void cambiar({ etiquetas: Array.from(new Set([...etiquetas, t])) });
  };

  const selector = (valor: string, opciones: { id: string; etiqueta: string }[], campo: string, etiqueta: string) => (
    <select className="mc-entrada" style={{ minHeight: 36, padding: '6px 28px 6px 10px' }} value={valor} aria-label={etiqueta} onChange={(e) => void cambiar({ [campo]: e.target.value || null })}>
      {opciones.map((o) => <option key={o.id} value={o.id}>{o.etiqueta}</option>)}
    </select>
  );

  return (
    <Seccion id="ficha-datos" titulo="Sus datos" acciones={<button type="button" className="mc-enlace" onClick={onEditar}>Editar</button>}>
      <Fila etiqueta="Teléfono">{telefonoLegible(cliente.telefono) || <span className="mc-apagado">Sin teléfono</span>}</Fila>
      <Fila etiqueta="Correo">{cliente.email || <span className="mc-apagado">Sin correo</span>}</Fila>
      <Fila etiqueta="Cumpleaños">{cumpleTexto(cliente.fecha_nacimiento) || <span className="mc-apagado">Sin fecha</span>}</Fila>
      {profHabitual ? <Fila etiqueta="Con quién">{profHabitual}</Fila> : null}
      {cliente.bebida_preferida ? <Fila etiqueta="Bebida">{cliente.bebida_preferida}</Fila> : null}
      {cliente.sensibilidades_cuero ? <Fila etiqueta="Cuero cabelludo">{cliente.sensibilidades_cuero}</Fila> : null}
      {migrada && cliente.como_nos_conocio ? <Fila etiqueta="Os conoció">{COMO_NOS_CONOCIO.find((o) => o.id === cliente.como_nos_conocio)?.etiqueta ?? cliente.como_nos_conocio}</Fila> : null}

      <div className="mc-campo">
        <span className="mc-etiqueta">Etiquetas</span>
        <div className="mc-etiquetas">
          {propias.map((e) => (
            <span key={e} className="mc-etiqueta-item">{e}<button type="button" aria-label={`Quitar ${e}`} onClick={() => void cambiar({ etiquetas: etiquetas.filter((x) => x !== e) })}>×</button></span>
          ))}
          <input
            className="mc-entrada"
            style={{ minHeight: 30, padding: '4px 10px', width: 130, borderRadius: 980, fontSize: 13 }}
            list="mc-etiquetas-salon"
            value={nueva}
            onChange={(e) => setNueva(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') anadir(); }}
            onBlur={anadir}
            placeholder="Añadir etiqueta"
            aria-label="Añadir etiqueta"
          />
          <datalist id="mc-etiquetas-salon">{sugeridas.slice(0, 30).map((e) => <option key={e} value={e} />)}</datalist>
        </div>
      </div>

      <details className="mc-pliegue">
        <summary>Preferencias y reglas</summary>
        <Fila etiqueta="Le escribes por" accion={selector(cliente.canal_preferido ?? 'whatsapp', CANALES, 'canal_preferido', 'Canal preferido')} />
        <Fila etiqueta="Señal online" accion={selector(cliente.deposito_perfil_override ?? '', SENAL, 'deposito_perfil_override', 'Señal al reservar online')} />
        {conNiveles && (niveles.data?.length ?? 0) > 0 ? (
          <Fila etiqueta="Nivel" accion={selector(cliente.nivel_fidelizacion_override ?? '', [{ id: '', etiqueta: 'Según sus visitas' }, ...(niveles.data ?? []).map((n) => ({ id: n.id, etiqueta: n.nombre }))], 'nivel_fidelizacion_override', 'Nivel de fidelidad')} />
        ) : null}
        <div className="mc-campo">
          <span className="mc-etiqueta">Ha dejado reseña</span>
          <div className="mc-opciones">
            {[{ tag: TAG_RESENO_SALON, etiqueta: local('Del salón') }, { tag: TAG_RESENO_MECHA, etiqueta: 'De las reservas' }].map(({ tag, etiqueta }) => {
              const tiene = etiquetas.includes(tag);
              return <button key={tag} type="button" className="mc-opcion" aria-pressed={tiene} onClick={() => void cambiar({ etiquetas: tiene ? etiquetas.filter((x) => x !== tag) : [...etiquetas, tag] })}>{etiqueta}</button>;
            })}
          </div>
        </div>
        <div className="mc-dos-campos">
          <label className="mc-campo"><span>Bebida</span><input className="mc-entrada" defaultValue={cliente.bebida_preferida ?? ''} onBlur={(e) => { if (e.target.value.trim() !== (cliente.bebida_preferida ?? '')) void cambiar({ bebida_preferida: e.target.value.trim() || null }); }} placeholder="Café solo" /></label>
          <label className="mc-campo"><span>Cuero cabelludo</span><input className="mc-entrada" defaultValue={cliente.sensibilidades_cuero ?? ''} onBlur={(e) => { if (e.target.value.trim() !== (cliente.sensibilidades_cuero ?? '')) void cambiar({ sensibilidades_cuero: e.target.value.trim() || null }); }} placeholder="Sensible al calor" /></label>
        </div>
      </details>
    </Seccion>
  );
}
