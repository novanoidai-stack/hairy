// Quien y que: los dos campos que hacen una cita. Se escribe, se elige con flechas
// e Intro, y si no existe se crea ahi mismo sin salir del compositor.
import { useEffect, useMemo, useRef, useState } from 'react';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { mensajeDeError } from '@/lib/errores';
import { fmtEuros } from '@/lib/agenda/estadoCita';
import { buscarClientas, buscarServicios, coincideExacto, datosDeNuevaClienta, normalizar } from '@/lib/agenda/buscadorCita';
import { textoDuracion } from '@/lib/agenda/reglasCita';
import { alergiaQueImporta } from '@/lib/agenda/presentacionCita';
import type { DetalleClienta } from '@/lib/agenda/operacionesCompositor';
import { Alergia, Aviso, Boton, IconoCerrar } from '../controles.web';
import { voz } from '@/lib/negocio/voz';

function useListaTeclado(longitud: number, onElegir: (i: number) => void, onSalir?: () => void) {
  const [activo, setActivo] = useState(0);
  useEffect(() => setActivo(0), [longitud]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActivo((a) => Math.min(longitud - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActivo((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter' && longitud > 0) {
      e.preventDefault();
      e.stopPropagation();
      onElegir(activo);
    } else if (e.key === 'Escape' && onSalir) {
      e.stopPropagation();
      onSalir();
    }
  };
  return { activo, setActivo, onKeyDown };
}

// --- Quien -------------------------------------------------------------------------

type OpcionClienta = { tipo: 'clienta'; c: any } | { tipo: 'crear' } | { tipo: 'sin' };

export function CampoClienta({
  clientes,
  recientes,
  elegida,
  sinClienta,
  detalle,
  enfocar,
  onElegir,
  onSinClienta,
  onQuitar,
  onCrear,
}: {
  clientes: any[];
  recientes: string[];
  elegida: any | null;
  sinClienta: boolean;
  detalle: DetalleClienta | null;
  enfocar?: boolean;
  onElegir: (c: any) => void;
  onSinClienta: () => void;
  onQuitar: () => void;
  onCrear: (nombre: string, telefono: string) => Promise<void>;
}) {
  const [q, setQ] = useState('');
  const [nueva, setNueva] = useState<{ nombre: string; telefono: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (enfocar && !elegida && !sinClienta) input.current?.focus();
  }, [enfocar, elegida, sinClienta]);

  const opciones = useMemo<OpcionClienta[]>(() => {
    const lista = q.trim()
      ? buscarClientas(clientes, q, 6)
      : recientes.map((id) => clientes.find((c) => c.id === id)).filter(Boolean).slice(0, 5);
    const out: OpcionClienta[] = lista.map((c) => ({ tipo: 'clienta', c }));
    if (q.trim() && !coincideExacto(clientes, q)) out.push({ tipo: 'crear' });
    if (!q.trim()) out.push({ tipo: 'sin' });
    return out;
  }, [q, clientes, recientes]);

  const elegir = (o: OpcionClienta) => {
    setError('');
    if (o.tipo === 'clienta') {
      onElegir(o.c);
      setQ('');
    } else if (o.tipo === 'sin') onSinClienta();
    else setNueva(datosDeNuevaClienta(q));
  };
  const teclado = useListaTeclado(opciones.length, (i) => elegir(opciones[i]));

  const crear = async () => {
    if (!nueva?.nombre.trim()) {
      setError(voz('Escribe el nombre de la clienta.', 'Escribe el nombre del cliente.'));
      return;
    }
    setOcupado(true);
    setError('');
    try {
      await onCrear(nueva.nombre, nueva.telefono);
      setNueva(null);
      setQ('');
    } catch (e) {
      setError(mensajeDeError(e, voz('No se pudo crear la clienta.', 'No se pudo crear el cliente.')));
    } finally {
      setOcupado(false);
    }
  };

  if (elegida || sinClienta) {
    const alergia = alergiaQueImporta(detalle?.alergias ?? elegida?.alergias);
    return (
      <div data-zona="cliente">
        <div className="ci-elegido">
          <span className="ci-elegido-txt">
            <span className="ci-elegido-nombre">{elegida?.nombre ?? voz('Sin clienta', 'Sin cliente')}</span>
            {elegida?.telefono && <span className="ci-elegido-detalle">{elegida.telefono}</span>}
          </span>
          <button type="button" className="ci-quitar" aria-label={voz('Cambiar clienta', 'Cambiar cliente')} onClick={onQuitar}><IconoCerrar /></button>
        </div>
        {alergia && <Alergia texto={alergia} estilo={{ margin: '8px 0 0' }} />}
        {detalle?.bloqueado && (
          <Aviso tono="aviso">{voz('Clienta bloqueada', 'Cliente bloqueado')}{detalle.bloqueo_motivo ? `: ${detalle.bloqueo_motivo}` : '.'}</Aviso>
        )}
        {Number(detalle?.noshows_count) > 0 && (
          <Aviso tono="info">No vino {detalle?.noshows_count} {detalle?.noshows_count === 1 ? 'vez' : 'veces'}.</Aviso>
        )}
      </div>
    );
  }

  if (nueva) {
    return (
      <div data-zona="cliente">
        <input
          className="ci-entrada"
          autoFocus
          value={nueva.nombre}
          placeholder={voz('Nombre de la clienta', 'Nombre del cliente')}
          aria-label={voz('Nombre de la clienta', 'Nombre del cliente')}
          onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              crear();
            }
          }}
        />
        <div style={{ margin: '10px 0' }}>
          <PhoneInput value={nueva.telefono} onChange={(v) => setNueva({ ...nueva, telefono: v })} placeholder="Teléfono (opcional)" compact />
        </div>
        {error && <Aviso tono="error">{error}</Aviso>}
        <div className="ci-puerta-botones">
          <Boton onClick={() => setNueva(null)} disabled={ocupado}>Volver</Boton>
          <Boton variante="principal" cargando={ocupado} onClick={crear}>{voz('Crear clienta', 'Crear cliente')}</Boton>
        </div>
      </div>
    );
  }

  return (
    <div data-zona="cliente">
      <input
        ref={input}
        className="ci-entrada"
        value={q}
        placeholder="¿Quién viene?"
        aria-label={voz('Clienta', 'Cliente')}
        autoComplete="off"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={teclado.onKeyDown}
      />
      <div className="ci-resultados" role="listbox" aria-label={voz('Clientas', 'Clientes')}>
        {!q.trim() && recientes.length > 0 && <div className="ci-grupo-lista">Recientes</div>}
        {opciones.map((o, i) => (
          <button
            key={o.tipo === 'clienta' ? o.c.id : o.tipo}
            type="button"
            role="option"
            aria-selected={i === teclado.activo}
            className="ci-opcion"
            onMouseEnter={() => teclado.setActivo(i)}
            onClick={() => elegir(o)}
          >
            {o.tipo === 'clienta' && (
              <span className="ci-opcion-txt">
                <span className="ci-opcion-nombre">{o.c.nombre}</span>
                {o.c.telefono && <span className="ci-opcion-detalle">{o.c.telefono}</span>}
              </span>
            )}
            {o.tipo === 'crear' && (
              <span className="ci-opcion-txt"><span className="ci-opcion-nombre">Crear «{q.trim()}»</span></span>
            )}
            {o.tipo === 'sin' && (
              <span className="ci-opcion-txt"><span className="ci-opcion-nombre" style={{ color: 'var(--m-tinta-2)' }}>{voz('Sin clienta', 'Sin cliente')}</span></span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

// --- Que ---------------------------------------------------------------------------

export interface ServicioOfrecido {
  id: string;
  nombre: string;
  categoria_id?: string | null;
  minutos: number;
  precioCents: number;
  /** Cabe en el reposo que se esta aprovechando. */
  cabeEnReposo?: boolean;
}

type OpcionServicio = { tipo: 'servicio'; s: ServicioOfrecido } | { tipo: 'puntual' };

export function CampoServicio({
  servicios,
  categorias,
  habituales,
  enfocar,
  etiqueta = '¿Qué se hace?',
  onElegir,
  onPuntual,
  onCancelar,
}: {
  servicios: ServicioOfrecido[];
  categorias: any[];
  habituales: string[];
  enfocar?: boolean;
  etiqueta?: string;
  onElegir: (id: string) => void;
  onPuntual: (nombre: string, precio: number, minutos: number) => Promise<void>;
  onCancelar?: () => void;
}) {
  const [q, setQ] = useState('');
  const [puntual, setPuntual] = useState<{ nombre: string; precio: string; minutos: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (enfocar) input.current?.focus();
  }, [enfocar]);

  const secciones = useMemo(() => {
    if (q.trim()) return [{ titulo: '', items: buscarServicios(servicios, q, 12) }];
    const suyos = habituales.map((id) => servicios.find((s) => s.id === id)).filter(Boolean) as ServicioOfrecido[];
    const out: Array<{ titulo: string; items: ServicioOfrecido[] }> = [];
    const caben = servicios.filter((s) => s.cabeEnReposo);
    if (caben.length > 0) out.push({ titulo: 'Caben en el reposo', items: caben.slice(0, 6) });
    if (suyos.length > 0) out.push({ titulo: 'Lo suyo', items: suyos });
    for (const c of categorias) {
      const items = servicios.filter((s) => s.categoria_id === c.id);
      if (items.length > 0) out.push({ titulo: c.nombre, items });
    }
    const sueltos = servicios.filter((s) => !s.categoria_id);
    if (sueltos.length > 0) out.push({ titulo: 'Otros', items: sueltos });
    return out;
  }, [q, servicios, categorias, habituales]);

  const opciones = useMemo<OpcionServicio[]>(() => {
    const out: OpcionServicio[] = secciones.flatMap((g) => g.items.map((s) => ({ tipo: 'servicio', s }) as OpcionServicio));
    const exacto = servicios.some((s) => normalizar(s.nombre) === normalizar(q));
    if (!exacto) out.push({ tipo: 'puntual' });
    return out;
  }, [secciones, servicios, q]);

  const elegir = (o: OpcionServicio) => {
    if (o.tipo === 'servicio') {
      onElegir(o.s.id);
      setQ('');
    } else setPuntual({ nombre: q.trim(), precio: '', minutos: '30' });
  };
  const teclado = useListaTeclado(opciones.length, (i) => elegir(opciones[i]), onCancelar);

  const crear = async () => {
    if (!puntual) return;
    const precio = parseFloat(puntual.precio.replace(',', '.')) || 0;
    if (!puntual.nombre.trim()) return setError('Ponle un nombre al servicio.');
    if (precio <= 0) return setError('El precio tiene que ser mayor que 0.');
    setOcupado(true);
    setError('');
    try {
      await onPuntual(puntual.nombre, precio, parseInt(puntual.minutos, 10) || 30);
      setPuntual(null);
      setQ('');
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo crear el servicio.'));
    } finally {
      setOcupado(false);
    }
  };

  if (puntual) {
    const alPulsar = (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        crear();
      }
    };
    return (
      <div>
        <input className="ci-entrada" autoFocus value={puntual.nombre} placeholder="Nombre del servicio" aria-label="Nombre del servicio" onChange={(e) => setPuntual({ ...puntual, nombre: e.target.value })} onKeyDown={alPulsar} />
        <p className="ci-nota" style={{ marginTop: 8 }}>Para un caso puntual: no entra en tu carta.</p>
        <div className="ci-rejilla-2" style={{ marginTop: 8 }}>
          <input className="ci-campo" inputMode="decimal" value={puntual.precio} placeholder="Precio (€)" aria-label="Precio" onChange={(e) => setPuntual({ ...puntual, precio: e.target.value })} onKeyDown={alPulsar} />
          <input className="ci-campo" inputMode="numeric" value={puntual.minutos} placeholder="Minutos" aria-label="Minutos" onChange={(e) => setPuntual({ ...puntual, minutos: e.target.value.replace(/\D/g, '') })} onKeyDown={alPulsar} />
        </div>
        <div className="ci-chips" style={{ margin: '8px 0' }}>
          {['15', '30', '45', '60'].map((m) => (
            <button key={m} type="button" className={`ci-chip${puntual.minutos === m ? ' ci-chip--activo' : ''}`} onClick={() => setPuntual({ ...puntual, minutos: m })}>{m} min</button>
          ))}
        </div>
        {error && <Aviso tono="error">{error}</Aviso>}
        <div className="ci-puerta-botones">
          <Boton onClick={() => setPuntual(null)} disabled={ocupado}>Volver</Boton>
          <Boton variante="principal" cargando={ocupado} onClick={crear}>Crear y elegir</Boton>
        </div>
      </div>
    );
  }

  let i = -1;
  return (
    <div data-zona="servicio">
      <input
        ref={input}
        className="ci-entrada"
        value={q}
        placeholder={etiqueta}
        aria-label="Servicio"
        autoComplete="off"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={teclado.onKeyDown}
      />
      <div className="ci-resultados" role="listbox" aria-label="Servicios">
        {secciones.map((g) => (
          <div key={g.titulo || 'resultados'}>
            {g.titulo && <div className="ci-grupo-lista">{g.titulo}</div>}
            {g.items.map((s) => {
              i += 1;
              const n = i;
              return (
                <button
                  key={`${g.titulo}-${s.id}`}
                  type="button"
                  role="option"
                  aria-selected={n === teclado.activo}
                  className="ci-opcion"
                  onMouseEnter={() => teclado.setActivo(n)}
                  onClick={() => elegir({ tipo: 'servicio', s })}
                >
                  <span className="ci-opcion-txt"><span className="ci-opcion-nombre">{s.nombre}</span></span>
                  <span className="ci-opcion-dato">{textoDuracion(s.minutos)} · {fmtEuros(s.precioCents)}</span>
                </button>
              );
            })}
          </div>
        ))}
        {opciones[opciones.length - 1]?.tipo === 'puntual' && (
          <button
            type="button"
            role="option"
            aria-selected={teclado.activo === opciones.length - 1}
            className="ci-opcion"
            onMouseEnter={() => teclado.setActivo(opciones.length - 1)}
            onClick={() => elegir({ tipo: 'puntual' })}
          >
            <span className="ci-opcion-txt">
              <span className="ci-opcion-nombre" style={{ color: 'var(--m-tinta-2)' }}>
                {q.trim() ? `Crear «${q.trim()}» como servicio puntual` : 'Servicio puntual'}
              </span>
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
