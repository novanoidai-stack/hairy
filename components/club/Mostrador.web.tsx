// El mostrador: por que se cambian las fichas, cuantos salen al mes y lo que cuesta.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { costeDelMostrador, gastoPara } from '@/lib/club/cuentas';
import { fichas } from '@/lib/club/textos';
import type { PanelClub, PremioClub, TipoPremio } from '@/lib/club/tipos';
import { cambiar } from '@/lib/club/useClub';
import { FRESCURA } from '@/lib/datos/queryClient';
import { aCentimos, centimosATexto, formatEUR, formatNumero } from '@/lib/dinero';
import { supabase } from '@/lib/supabase';
import { Boton, Campo, Dialogo, Entrada, Fila, Hoja, Lista, Pliegue, Seccion, Selector } from '@/components/numeros/kit.web';
import { entre, fraseDe, guardarAjustes, irAlFallo, leerEntero, type Acciones } from './comun.web';

const euros = (cents: number) => formatEUR(cents, { decimales: 'auto' });
/** «A», «B» y «C». */
export const entreComillas = (cosas: ReadonlyArray<{ nombre: string }>) =>
  cosas.map((c) => `«${c.nombre}»`).join(', ').replace(/, ([^,]*)$/, ' y $1');

export function Mostrador({ negocioId, panel, gestiona, acciones }: { negocioId: string; panel: PanelClub; gestiona: boolean; acciones: Acciones }) {
  const [editando, setEditando] = useState<PremioClub | 'nuevo' | null>(null);
  const puestos = panel.premios.filter((p) => p.activo);
  const retirados = panel.premios.filter((p) => !p.activo);
  const coste = costeDelMostrador(panel.premios);

  const detalle = (p: PremioClub) => {
    const mes = p.al_mes === null ? `${formatNumero(p.dados)} este mes, sin tope` : `${formatNumero(p.dados)} de ${formatNumero(p.al_mes)} este mes`;
    if (!gestiona) return p.al_mes === null ? undefined : p.dados >= p.al_mes ? 'Este mes ya no quedan' : `Quedan ${formatNumero(p.al_mes - p.dados)} este mes`;
    return `${mes}. ${p.coste_cents > 0 ? `Te cuesta ${euros(p.coste_cents)}` : 'Sin poner lo que te cuesta'}.`;
  };
  const fila = (p: PremioClub) => (
    <Fila key={p.id} data-premio={p.nombre} titulo={p.nombre} detalle={detalle(p)} valor={fichas(p.fichas)} flecha={gestiona} onPress={gestiona ? () => setEditando(p) : undefined} />
  );

  return (
    <Seccion
      titulo="El mostrador" texto={puestos.length === 0 ? undefined : 'Por lo que se cambian las fichas.'}
      accion={gestiona ? <Boton onClick={() => setEditando('nuevo')}>Nuevo premio</Boton> : undefined}
    >
      {puestos.length > 0 ? <Lista entera>{puestos.map(fila)}</Lista> : (
        <p className="n-parrafo">{gestiona ? 'Está vacío. Pon el primero: algo que te cueste poco y guste, como una bebida.' : 'Aún no hay premios.'}</p>
      )}
      {gestiona && puestos.length > 0 ? (
        <p className="n-parrafo" style={{ marginTop: 14 }} data-club="coste-mostrador">
          {coste.cents > 0 ? <>Si se los llevan todos, te cuesta <b className="n-fuerte" style={{ color: 'var(--m-tinta)' }}>{euros(coste.cents)}</b> al mes. </> : null}
          {coste.sinTope.length > 0 ? `${entreComillas(coste.sinTope)} no ${coste.sinTope.length === 1 ? 'tiene' : 'tienen'} tope: sin tope, no hay máximo. ` : ''}
          {coste.sinCoste.length > 0 ? `${coste.cents > 0 ? 'No cuenta' : 'Falta lo que te cuesta'} ${entreComillas(coste.sinCoste)}${coste.cents > 0 ? ': falta poner lo que te cuesta' : ''}.` : ''}
        </p>
      ) : null}
      {gestiona && retirados.length > 0 ? (
        <Pliegue titulo="Retirados" nota={formatNumero(retirados.length)}><Lista entera sinLinea>{retirados.map(fila)}</Lista></Pliegue>
      ) : null}
      {editando ? (
        <HojaPremio
          key={editando === 'nuevo' ? 'nuevo' : editando.id} premio={editando === 'nuevo' ? null : editando}
          negocioId={negocioId} panel={panel} acciones={acciones} onCerrar={() => setEditando(null)}
        />
      ) : null}
    </Seccion>
  );
}

const TIPOS: Array<{ valor: TipoPremio; etiqueta: string }> = [
  { valor: 'otro', etiqueta: 'Algo que entregas en mano' },
  { valor: 'servicio', etiqueta: 'Un servicio gratis' },
  { valor: 'descuento', etiqueta: 'Dinero menos al pagar' },
  { valor: 'producto', etiqueta: 'Un producto de tu stock' },
];

interface Elegible { id: string; nombre: string; activo: boolean | null; precio?: number | null }

/** Lo que hay a la venta. Lo que ya tenia puesto el premio sale aunque se haya retirado. */
function useElegibles(tabla: 'servicios' | 'productos', negocioId: string, puesto: string, haceFalta: boolean) {
  const { data, isError, isPending } = useQuery({
    queryKey: [tabla, negocioId, 'elegibles'],
    queryFn: async () => {
      const { data: filas, error } = await supabase.from(tabla)
        .select(tabla === 'servicios' ? 'id, nombre, activo, precio' : 'id, nombre, activo').eq('negocio_id', negocioId).order('nombre').limit(1000);
      if (error) throw error;
      return filas as unknown as Elegible[];
    },
    enabled: haceFalta && !!negocioId,
    staleTime: FRESCURA.listado,
  });
  return { lista: (data ?? []).filter((x) => x.activo !== false || x.id === puesto), isError, isPending };
}

function HojaPremio({ premio, negocioId, panel, acciones, onCerrar }: {
  premio: PremioClub | null; negocioId: string; panel: PanelClub; acciones: Acciones; onCerrar: () => void;
}) {
  const [nombre, setNombre] = useState(premio?.nombre ?? '');
  const [detalle, setDetalle] = useState(premio?.detalle ?? '');
  const [tipo, setTipo] = useState<TipoPremio>(premio?.tipo ?? 'otro');
  const [servicio, setServicio] = useState(premio?.servicio_id ?? '');
  const [producto, setProducto] = useState(premio?.producto_id ?? '');
  const [importe, setImporte] = useState(premio?.importe_cents ? centimosATexto(premio.importe_cents) : '');
  const [cuesta, setCuesta] = useState(premio ? String(premio.fichas) : '');
  const [alMes, setAlMes] = useState(premio ? (premio.al_mes === null ? '' : String(premio.al_mes)) : '10');
  const [porPersona, setPorPersona] = useState(String(premio?.por_persona ?? 1));
  const [coste, setCoste] = useState(premio?.coste_cents ? centimosATexto(premio.coste_cents) : '');
  const [intentado, setIntentado] = useState(false);
  const [quitar, setQuitar] = useState(false);

  const servicios = useElegibles('servicios', negocioId, servicio, tipo === 'servicio');
  const productos = useElegibles('productos', negocioId, producto, tipo === 'producto');

  // Lo que hay que gastar para llegar: es lo que dice si un premio esta bien puesto.
  const fichasEscritas = leerEntero(cuesta, 1, 100_000);
  const gasto = fichasEscritas === null ? null : gastoPara(fichasEscritas, panel.ajustes.por_euro);
  // Sus cartas siguen saliendo en los sobres aunque deje el mostrador: se apagan a la vez.
  const susCartas = panel.cartas.filter((c) => c.activo && c.premio_id === premio?.id);
  const esDeColeccion = !!premio && panel.ajustes.coleccion_premio_id === premio.id;

  const elegirServicio = (id: string) => {
    const s = servicios.lista.find((x) => x.id === id);
    setServicio(id);
    if (s && !nombre.trim()) setNombre(`${s.nombre} gratis`);
  };
  const elegirProducto = (id: string) => {
    setProducto(id);
    if (!nombre.trim()) setNombre(productos.lista.find((x) => x.id === id)?.nombre ?? '');
  };

  const cents = importe.trim() ? aCentimos(importe) : null;
  const costeCents = coste.trim() ? aCentimos(coste) : tipo === 'descuento' ? cents : 0;
  const tope = alMes.trim() ? leerEntero(alMes, 0, 10_000) : null;
  const cada = leerEntero(porPersona, 1, 31);
  const errores: Record<string, string> = {};
  if (!nombre.trim()) errores.nombre = 'Ponle un nombre.';
  if (fichasEscritas === null) errores.fichas = entre(1, 100_000);
  if (tipo === 'servicio' && !servicio) errores.servicio = 'Elige qué servicio es.';
  if (tipo === 'producto' && !producto) errores.producto = 'Elige qué producto es.';
  if (tipo === 'descuento' && (cents === null || cents < 1 || cents > 100_000)) errores.importe = 'Entre 0,01 € y 1.000 €.';
  if (alMes.trim() && tope === null) errores.al_mes = `${entre(0, 10_000)} Vacío, sin tope.`;
  if (cada === null) errores.por_persona = entre(1, 31);
  if (coste.trim() && (costeCents === null || costeCents < 0 || costeCents > 100_000)) errores.coste = 'Entre 0 € y 1.000 €.';
  // No se riñe a quien aun esta escribiendo: se dice al guardar, y se quita en cuanto se arregla.
  const mal = intentado ? errores : {};

  const guardar = () => {
    setIntentado(true);
    if (Object.keys(errores).length > 0) { irAlFallo(); return; }

    const datos = {
      ...(premio ? { id: premio.id } : {}),
      nombre: nombre.trim(), detalle: detalle.trim() || null, tipo, fichas: fichasEscritas, al_mes: tope, por_persona: cada,
      coste_cents: costeCents, servicio_id: tipo === 'servicio' ? servicio : null, producto_id: tipo === 'producto' ? producto : null,
      importe_cents: tipo === 'descuento' ? cents : null, activo: true,
    };
    const hecho = !premio ? 'Premio puesto' : premio.activo ? 'Guardado' : 'Premio puesto otra vez';
    void acciones.hacer(() => cambiar('club_guardar_premio', { p_premio: datos }, fraseDe('premio')), hecho)
      .then((bien) => { if (bien) onCerrar(); });
  };

  const quitarlo = () => {
    if (!premio) return;
    void acciones.hacer(async () => {
      for (const c of susCartas) await cambiar('club_guardar_carta', { p_carta: { id: c.id, activo: false } }, fraseDe('carta'));
      if (esDeColeccion) await guardarAjustes({ coleccion_premio_id: null });
      return cambiar('club_quitar_premio', { p_premio_id: premio.id }, fraseDe('premio'));
    }, 'Premio retirado').then((bien) => { setQuitar(false); if (bien) onCerrar(); });
  };

  return (
    <>
      <Hoja
        titulo={premio ? premio.nombre : 'Nuevo premio'} detalle={premio && !premio.activo ? 'Está retirado: no se ve en el club.' : undefined}
        onCerrar={() => { if (quitar) setQuitar(false); else onCerrar(); }}
        pie={(
          <div style={{ display: 'flex', gap: 8 }}>
            {premio?.activo ? <Boton tipo="peligro" disabled={acciones.ocupado} onClick={() => setQuitar(true)}>Retirar</Boton> : null}
            <Boton tipo="principal" ancho disabled={acciones.ocupado} onClick={guardar}>{premio && !premio.activo ? 'Volver a ponerlo' : 'Guardar'}</Boton>
          </div>
        )}
      >
        <Campo etiqueta="Qué es">
          <Selector value={tipo} onChange={(e) => setTipo(e.target.value as TipoPremio)}>
            {TIPOS.map((t) => <option key={t.valor} value={t.valor}>{t.etiqueta}</option>)}
          </Selector>
        </Campo>
        {tipo === 'servicio' ? (
          <Campo etiqueta="Qué servicio" error={mal.servicio ?? (servicios.isError ? 'No se han podido cargar tus servicios. Cierra y vuelve a abrir.' : undefined)}>
            <Selector value={servicio} onChange={(e) => elegirServicio(e.target.value)}>
              <option value="">{servicios.isPending ? 'Cargando…' : 'Elige uno'}</option>
              {servicios.lista.map((s) => <option key={s.id} value={s.id}>{s.nombre}{s.precio ? ` (${euros(Math.round(s.precio * 100))})` : ''}</option>)}
            </Selector>
          </Campo>
        ) : null}
        {tipo === 'producto' ? (
          <Campo
            etiqueta="Qué producto" ayuda={!productos.isPending && productos.lista.length === 0 ? 'No tienes productos en tu stock.' : 'Al entregarlo se quita uno de tu stock.'}
            error={mal.producto ?? (productos.isError ? 'No se han podido cargar tus productos. Cierra y vuelve a abrir.' : undefined)}
          >
            <Selector value={producto} onChange={(e) => elegirProducto(e.target.value)}>
              <option value="">{productos.isPending ? 'Cargando…' : 'Elige uno'}</option>
              {productos.lista.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </Selector>
          </Campo>
        ) : null}
        {tipo === 'descuento' ? (
          <Campo etiqueta="Cuánto quita" error={mal.importe}>
            <Entrada importe value={importe} placeholder="0 €" onChange={(e) => setImporte(e.target.value)} />
          </Campo>
        ) : null}
        <Campo etiqueta="Nombre" error={mal.nombre}>
          <Entrada value={nombre} maxLength={60} placeholder="Una bebida" onChange={(e) => setNombre(e.target.value)} />
        </Campo>
        <Campo etiqueta="Condiciones, si las hay">
          <Entrada value={detalle} maxLength={120} placeholder="De lunes a jueves" onChange={(e) => setDetalle(e.target.value)} />
        </Campo>
        <Campo
          etiqueta="Cuántas fichas pide" error={mal.fichas}
          ayuda={gasto === null ? undefined : `Se juntan gastando ${euros(gasto)} en servicios.`}
        >
          <Entrada inputMode="numeric" value={cuesta} placeholder="300" onChange={(e) => setCuesta(e.target.value)} />
        </Campo>
        <div className="n-rejilla-2">
          <Campo etiqueta="Cuántos al mes" error={mal.al_mes} ayuda={alMes.trim() ? 'Entre todos.' : 'Sin tope, no hay máximo.'}>
            <Entrada inputMode="numeric" value={alMes} placeholder="Sin tope" onChange={(e) => setAlMes(e.target.value)} />
          </Campo>
          <Campo etiqueta="Por persona al mes" error={mal.por_persona}>
            <Entrada inputMode="numeric" value={porPersona} onChange={(e) => setPorPersona(e.target.value)} />
          </Campo>
        </div>
        <Campo
          etiqueta="Lo que te cuesta a ti cada uno" error={mal.coste}
          ayuda={tipo === 'descuento' ? 'Vacío: lo mismo que quita. En el club no se ve.' : 'Lo que pagas tú, no el precio de venta. En el club no se ve.'}
        >
          <Entrada importe value={coste} placeholder={tipo === 'descuento' ? importe || '0 €' : '0 €'} onChange={(e) => setCoste(e.target.value)} />
        </Campo>
      </Hoja>
      {quitar && premio ? (
        <Dialogo
          titulo={`¿Retiras «${premio.nombre}»?`} confirmar="Retirar" cancelar="Dejarlo" peligro ocupado={acciones.ocupado}
          texto={`Deja de verse en el club. Los vales que ya se han dado siguen valiendo.${susCartas.length > 0 ? ' También deja de salir en los sobres.' : ''}${esDeColeccion ? ' Era el premio de la colección: elige otro en los sobres.' : ''}`}
          onConfirmar={quitarlo} onCancelar={() => setQuitar(false)}
        />
      ) : null}
    </>
  );
}
