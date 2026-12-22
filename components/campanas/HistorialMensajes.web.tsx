// Todo lo que el salon ha mandado: automaticos de cita, campanas y avisos de lista de espera.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { mensajeDeError } from '@/lib/errores';
import {
  type MensajeHistorial, type TipoMensaje,
  cargarHistorialMensajes, resumenMensaje, motivoFallo, rutaCita,
  TIPO_MENSAJE_META, ESTADO_MENSAJE_META,
} from '@/lib/historialMensajes';
import { telefonoLegible } from '@/lib/clientes/telefono';
import { Boton, Icono } from '@/components/clientes/kit.web';
import { local } from '@/lib/negocio/local';

const TIPOS_ORDEN: TipoMensaje[] = ['confirmacion', 'recordatorio', 'resena', 'senal', 'campana', 'lista_espera'];

const fmtDia = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const fmtHora = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

export function HistorialMensajes({ isMobile: _isMobile }: { isMobile: boolean }) {
  const router = useRouter();
  const [tipo, setTipo] = useState<TipoMensaje | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [buscar, setBuscar] = useState('');
  const [items, setItems] = useState<MensajeHistorial[]>([]);
  const [total, setTotal] = useState(0);
  const [conteos, setConteos] = useState<Partial<Record<TipoMensaje, number>>>({});
  const [cargando, setCargando] = useState(true);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Descarta respuestas viejas si el filtro cambia mientras una peticion vuela.
  const peticion = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setBuscar(busqueda), 350);
    return () => clearTimeout(t);
  }, [busqueda]);

  useEffect(() => {
    const n = ++peticion.current;
    setCargando(true);
    setError(null);
    cargarHistorialMensajes(tipo, buscar, 0)
      .then((p) => { if (n === peticion.current) { setItems(p.items); setTotal(p.total); setConteos(p.conteos); } })
      .catch((e) => { if (n === peticion.current) setError(mensajeDeError(e, 'No se ha podido cargar lo enviado.')); })
      .finally(() => { if (n === peticion.current) setCargando(false); });
  }, [tipo, buscar]);

  async function cargarMas() {
    const n = peticion.current;
    setCargandoMas(true);
    try {
      const p = await cargarHistorialMensajes(tipo, buscar, items.length);
      if (n === peticion.current) { setItems((prev) => [...prev, ...p.items]); setTotal(p.total); }
    } catch (e) {
      setError(mensajeDeError(e, 'No se han podido cargar más mensajes.'));
    } finally {
      setCargandoMas(false);
    }
  }

  const todos = TIPOS_ORDEN.reduce((s, k) => s + (conteos[k] ?? 0), 0);

  return (
    <div>
      <label className="mc-busca" style={{ margin: '12px 0 2px' }}>
        <Icono nombre="buscar" tam={16} />
        <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre o teléfono" aria-label="Buscar en lo enviado" />
      </label>
      <div className="mc-filtros" style={{ padding: '6px 0 8px' }} role="group" aria-label="Tipo de mensaje">
        <button type="button" className="mc-filtro" aria-pressed={tipo === null} onClick={() => setTipo(null)}>Todos <span>{todos}</span></button>
        {TIPOS_ORDEN.filter((k) => (conteos[k] ?? 0) > 0 || tipo === k).map((k) => (
          <button key={k} type="button" className="mc-filtro" aria-pressed={tipo === k} onClick={() => setTipo(k)}>{TIPO_MENSAJE_META[k].plural} <span>{conteos[k] ?? 0}</span></button>
        ))}
      </div>

      {error ? <p className="mc-texto-error">{error}</p> : null}
      {cargando ? <p className="mc-segundo" style={{ padding: '12px 0' }}>Cargando…</p> : null}
      {!cargando && items.length === 0 ? <p className="mc-segundo" style={{ padding: '12px 0' }}>{buscar.trim() || tipo ? 'Nada con este filtro.' : local('Tu salón todavía no ha enviado ningún mensaje.')}</p> : null}

      {!cargando ? items.map((m) => {
        const fecha = new Date(m.fecha);
        const motivo = motivoFallo(m);
        const ruta = rutaCita(m);
        return (
          <div key={m.id} className="mc-visita">
            <span className="mc-visita-fecha">{fmtDia.format(fecha)}<br />{fmtHora.format(fecha)}</span>
            <span className="mc-visita-texto">
              <strong>{m.nombre || 'Sin nombre'}</strong>
              <span>{m.campana ? `${m.campana} · ` : ''}{resumenMensaje(m)}</span>
              {m.contacto ? <span>{telefonoLegible(m.contacto)}{m.canal === 'email' ? ' · Correo' : ''}</span> : null}
            </span>
            <span style={{ flexShrink: 0, textAlign: 'right', fontSize: 13 }}>
              <span style={m.estado === 'fallido' ? { color: 'var(--mc-error)' } : undefined}>{ESTADO_MENSAJE_META[m.estado].label}</span>
              {motivo ? <span className="mc-segundo" style={{ display: 'block', maxWidth: 160 }}>{motivo}</span> : null}
              {ruta ? <button type="button" className="mc-enlace" style={{ display: 'block', marginLeft: 'auto' }} onClick={() => router.push(ruta as never)}>Ver cita</button> : null}
            </span>
          </div>
        );
      }) : null}

      {!cargando && items.length > 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 14 }}>
          <span className="mc-segundo" style={{ fontSize: 13 }}>{items.length} de {total}</span>
          {items.length < total ? <Boton pequeno onClick={() => void cargarMas()} disabled={cargandoMas}>{cargandoMas ? 'Cargando…' : 'Cargar más'}</Boton> : null}
        </div>
      ) : null}
    </div>
  );
}
