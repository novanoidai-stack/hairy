// Dar de alta o editar una clienta. Si el telefono ya esta en la cartera se dice antes de guardar:
// el indice unico solo para el mismo texto, y "600666777" y "+34600666777" entraban como dos personas.
import { useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { mensajeDeError } from '@/lib/errores';
import type { ClienteCartera } from '@/lib/clientes/cartera';
import { mismoTelefono } from '@/lib/clientes/telefono';
import { guardarCliente } from '@/lib/datos/cartera';
import type { ClienteCompleto } from '@/lib/datos/fichaCliente';
import { Boton, Campo, Hoja } from '../kit.web';
import { voz } from '@/lib/negocio/voz';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const COMO_NOS_CONOCIO = [
  { id: 'recomendacion', etiqueta: 'Se lo recomendó alguien' },
  { id: 'instagram', etiqueta: 'Instagram' },
  { id: 'google', etiqueta: 'Google' },
  { id: 'paso', etiqueta: 'Pasaba por delante' },
  { id: 'portal', etiqueta: 'Reservó por el portal' },
  { id: 'otro', etiqueta: 'Otro' },
];

export function ClienteHoja({ cliente, deEntrada, negocioId, cartera, migrada, onCerrar, onGuardada, onAbrir }: {
  cliente: ClienteCompleto | null;
  /** Lo que ya se habia escrito en el buscador, para no teclearlo dos veces. */
  deEntrada?: { nombre: string; telefono: string };
  negocioId: string;
  cartera: ClienteCartera[];
  /** La columna de origen solo existe con la migracion aplicada. */
  migrada: boolean;
  onCerrar: () => void;
  onGuardada: (id: string) => void;
  onAbrir: (id: string) => void;
}) {
  const [nombre, setNombre] = useState(cliente?.nombre ?? deEntrada?.nombre ?? '');
  const [telefono, setTelefono] = useState(cliente?.telefono ?? deEntrada?.telefono ?? '');
  const [email, setEmail] = useState(cliente?.email ?? '');
  const inicial = /^\d{4}-(\d{2})-(\d{2})/.exec(cliente?.fecha_nacimiento ?? '');
  const [mes, setMes] = useState(inicial ? String(Number(inicial[1])) : '');
  const [dia, setDia] = useState(inicial ? String(Number(inicial[2])) : '');
  const [alergias, setAlergias] = useState((cliente?.alergias ?? '').trim());
  const [conocio, setConocio] = useState(cliente?.como_nos_conocio ?? '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const repetida = useMemo(() => {
    if (!telefono) return null;
    return cartera.find((c) => c.id !== cliente?.id && mismoTelefono(c.telefono, telefono)) ?? null;
  }, [telefono, cartera, cliente?.id]);

  async function guardar() {
    if (!nombre.trim()) { setError('Escribe su nombre.'); return; }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Ese correo no parece válido.'); return; }
    if (repetida) { setError(`Ese teléfono ya es de ${repetida.nombre}.`); return; }
    setGuardando(true);
    setError('');
    const dos = (n: string) => n.padStart(2, '0');
    const datos: Record<string, unknown> = {
      nombre: nombre.trim(),
      telefono: telefono.trim() || null,
      email: email.trim() || null,
      // El ano no se pide: solo sirve para felicitar. 1900 es el convenio de toda la app.
      fecha_nacimiento: mes && dia ? `1900-${dos(mes)}-${dos(dia)}` : null,
      alergias: alergias.trim() || null,
    };
    if (migrada) datos.como_nos_conocio = conocio || null;
    try {
      if (cliente) {
        await guardarCliente(cliente.id, datos);
        onGuardada(cliente.id);
      } else {
        const { data, error: e } = await supabase.from('clientes').insert({ ...datos, negocio_id: negocioId }).select('id').single();
        if (e) throw e;
        onGuardada(data.id as string);
      }
    } catch (e) {
      setError(mensajeDeError(e, 'No se ha podido guardar.'));
      setGuardando(false);
    }
  }

  return (
    <Hoja
      titulo={cliente ? 'Editar datos' : voz('Nueva clienta', 'Nuevo cliente')}
      onCerrar={onCerrar}
      bloqueada={guardando}
      pie={(
        <>
          <Boton tipo="texto" onClick={onCerrar}>Cancelar</Boton>
          <Boton tipo="primario" onClick={() => void guardar()} disabled={guardando}>{guardando ? 'Guardando…' : cliente ? 'Guardar' : voz('Crear clienta', 'Crear cliente')}</Boton>
        </>
      )}
    >
      <Campo etiqueta="Nombre">
        <input className="mc-entrada" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="María García" autoComplete="off" />
      </Campo>
      <div className="mc-campo">
        <span className="mc-etiqueta">Teléfono</span>
        <div className="mc-telefono"><PhoneInput value={telefono} onChange={(e164) => setTelefono(e164)} placeholder="611 234 567" /></div>
        {repetida ? (
          <small style={{ display: 'block', marginTop: 6, fontSize: 13 }}>
            Ese teléfono ya es de {repetida.nombre}. <button type="button" className="mc-enlace" style={{ color: 'var(--m-acento)' }} onClick={() => onAbrir(repetida.id)}>Abrir su ficha</button>
          </small>
        ) : null}
      </div>
      <Campo etiqueta="Correo">
        <input className="mc-entrada" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="maria@correo.es" autoComplete="off" />
      </Campo>
      <div className="mc-campo">
        <span className="mc-etiqueta">Cumpleaños</span>
        <div className="mc-dos-campos">
          <select className="mc-entrada" value={dia} onChange={(e) => setDia(e.target.value)} aria-label="Día">
            <option value="">Día</option>
            {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
          </select>
          <select className="mc-entrada" value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mes">
            <option value="">Mes</option>
            {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </div>
      </div>
      <Campo etiqueta="Alergias" ayuda="Se verá antes que nada en su ficha y en sus citas.">
        <textarea className="mc-entrada" rows={2} value={alergias} onChange={(e) => setAlergias(e.target.value)} placeholder="Parafenilendiamina, amoniaco, látex…" />
      </Campo>
      {migrada ? (
        <Campo etiqueta="Cómo os conoció">
          <select className="mc-entrada" value={conocio} onChange={(e) => setConocio(e.target.value)}>
            <option value="">Sin saber</option>
            {COMO_NOS_CONOCIO.map((o) => <option key={o.id} value={o.id}>{o.etiqueta}</option>)}
          </select>
        </Campo>
      ) : null}
      {error ? <p className="mc-texto-error" style={{ marginTop: 12 }}>{error}</p> : null}
    </Hoja>
  );
}
