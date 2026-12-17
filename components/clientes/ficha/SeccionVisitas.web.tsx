// La historia de la clienta. Fusiona las antiguas pestanas Historial y Productos: cada visita con lo
// que se llevo, y un toque para ver el detalle sin salir de la ficha.
import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { euros } from '@/lib/clientes/cartera';
import { construirHistorial, formulaAntiguaEnUnaLinea, formulaEnUnaLinea, formulasAntiguas, productosFavoritos, TIPOS_COLOR, type FichaColor, type FilaHistorial, type NombreId } from '@/lib/clientes/ficha';
import { useCitasCliente, useCobrosCliente, useFichasColor } from '@/lib/datos/fichaCliente';
import { Seccion } from '../kit.web';

const ESTADO: Record<string, string> = { no_vino: 'No vino', cancelada: 'Cancelada', proxima: 'Próxima', hecha: '' };

function fechaCorta(iso: string) {
  const d = new Date(iso);
  const mismoAnio = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', ...(mismoAnio ? {} : { year: '2-digit' }) });
}

function Visita({ f, fichas }: { f: FilaHistorial; fichas: FichaColor[] }) {
  const [abierta, setAbierta] = useState(false);
  const router = useRouter();
  const perdida = f.estado === 'no_vino' || f.estado === 'cancelada';
  const notas = f.citas.map((c) => c.notas).filter(Boolean) as string[];
  const cita = f.citas[0];
  const ids = new Set(f.citas.map((c) => c.id));
  const formulas = fichas.filter((x) => x.cita_id && ids.has(x.cita_id));
  const antiguas = formulas.length ? [] : formulasAntiguas(f.citas);
  return (
    <>
      <button type="button" className={`mc-visita${perdida ? ' mc-visita-perdida' : ''}`} aria-expanded={abierta} onClick={() => setAbierta((v) => !v)}>
        <span className="mc-visita-fecha">{fechaCorta(f.fecha)}</span>
        <span className="mc-visita-texto">
          <strong>{f.titulo}</strong>
          <span>{[ESTADO[f.estado], f.profesional, f.productos.length ? `+ ${f.productos.map((p) => p.nombre).join(', ')}` : ''].filter(Boolean).join(' · ')}</span>
        </span>
        {f.importeCents != null ? <span className="mc-visita-importe">{euros(f.importeCents)}</span> : null}
      </button>
      {abierta ? (
        <div className="mc-visita-detalle">
          <p>{new Date(f.fecha).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{f.compraSuelta ? '' : `, ${new Date(f.fecha).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`}</p>
          {formulas.map((x) => <p key={x.id}>{TIPOS_COLOR[x.tipo_servicio] ?? x.tipo_servicio}: {formulaEnUnaLinea(x) || x.marca_producto}</p>)}
          {antiguas.map((x) => <p key={x.id}>Fórmula: {formulaAntiguaEnUnaLinea(x)}</p>)}
          {f.productos.map((p) => <p key={p.nombre}>{p.nombre} ×{p.cantidad} · {euros(p.cents)}</p>)}
          {cita?.motivo_cancelacion ? <p>Motivo: {cita.motivo_cancelacion}</p> : null}
          {notas.map((n) => <p key={n} style={{ whiteSpace: 'pre-wrap' }}>{n}</p>)}
          {cita ? (
            <p style={{ marginTop: 6 }}>
              <button type="button" className="mc-enlace" onClick={() => router.push(`/(tabs)?fecha=${f.fecha.slice(0, 10)}&cita=${cita.id}` as never)}>Abrir en la agenda</button>
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

export function SeccionVisitas({ negocioId, clienteId, servicios, profesionales, refCaja }: {
  negocioId: string; clienteId: string; servicios: NombreId[]; profesionales: NombreId[]; refCaja?: (el: HTMLElement | null) => void;
}) {
  const citas = useCitasCliente(negocioId, clienteId);
  const cobros = useCobrosCliente(negocioId, clienteId);
  const fichas = useFichasColor(negocioId, clienteId);
  const [todas, setTodas] = useState(false);
  const historial = useMemo(
    () => construirHistorial(citas.data ?? [], cobros.data ?? [], servicios, profesionales, new Date()),
    [citas.data, cobros.data, servicios, profesionales],
  );
  const favoritos = useMemo(() => productosFavoritos(cobros.data ?? []), [cobros.data]);
  const visibles = todas ? historial : historial.slice(0, 5);
  return (
    <Seccion id="ficha-visitas" titulo="Visitas" refCaja={refCaja}>
      {citas.isLoading ? <p className="mc-segundo" style={{ padding: '12px 0' }}>Cargando…</p> : null}
      {citas.isError ? <p className="mc-texto-error" style={{ padding: '12px 0' }}>No se han podido cargar sus visitas. Recarga la página.</p> : null}
      {!citas.isLoading && historial.length === 0 ? <p className="mc-segundo" style={{ padding: '12px 0' }}>Todavía no hay citas en Mecha.</p> : null}
      {visibles.map((f) => <Visita key={f.id} f={f} fichas={fichas.data ?? []} />)}
      {historial.length > 5 && !todas ? <button type="button" className="mc-enlace" style={{ marginTop: 8 }} onClick={() => setTodas(true)}>Ver las {historial.length}</button> : null}
      {favoritos.length > 0 ? <p className="mc-segundo" style={{ marginTop: 10, fontSize: 13 }}>Lo que más se lleva: {favoritos.map((p) => `${p.nombre} ×${p.unidades}`).join(', ')}</p> : null}
    </Seccion>
  );
}
