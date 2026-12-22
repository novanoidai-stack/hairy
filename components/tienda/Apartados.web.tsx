// Lo que la gente ha apartado en la web y espera en el mostrador. Va lo primero en Stock: hay que quitarlo de
// la venta antes de que se lo lleve otro, y quien viene a recogerlo ensena un codigo de cuatro letras.
import './tienda.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { CobroSheet } from '@/components/pos/CobroSheet';
import { centimosATexto, contar, formatEUR, formatNumero } from '@/lib/dinero';
import { reportarError } from '@/lib/reportarError';
import { verApartados } from '@/lib/hooks/useAvisos';
import {
  coincide, conApartado, cuandoCorto, cuandoEs, diasHasta, importeDe, porQueNoEspera, quedaPara, queEs, repartir, type Apartado,
} from '@/lib/tienda/apartados';
import { cerrarApartado, cerrarVendido, cobradosAqui, ErrorTienda, esDeRed, fraseDeFallo, guardarTienda, ponerEnLaWeb } from '@/lib/tienda/datos';
import type { Tienda } from '@/lib/tienda/useTienda';
import {
  Aviso, Boton, Buscador, Dialogo, Enlace, Fila, Hoja, Lista, Pliegue, Seccion,
} from '@/components/numeros/kit.web';

type Mostrar = (texto: string, opciones?: { error?: boolean; accion?: { etiqueta: string; onPress: () => void } }) => void;

const RELOJ_MS = 30_000;

/** La hora, para quien deja la pantalla abierta: lo que caduca delante tiene que dejar de esperar. */
function useAhora(): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const poner = () => setAhora(Date.now());
    const reloj = setInterval(poner, RELOJ_MS);
    document.addEventListener('visibilitychange', poner);
    return () => { clearInterval(reloj); document.removeEventListener('visibilitychange', poner); };
  }, []);
  return ahora;
}

export function Apartados({ tienda, negocioId, gestor, existencias, agotadosEnLaWeb, pedido, onPedido, onOcupado, onVendido, onAjustes, onVerTienda, mostrar }: {
  tienda: Tienda;
  negocioId: string;
  gestor: boolean;
  /** Lo que queda de cada producto, para no guardar dos veces la misma pieza. */
  existencias: ReadonlyMap<string, number>;
  /** Vendidos que siguen ensenandose: con piezas unicas se acumulan. */
  agotadosEnLaWeb: string[];
  /** El que se ha pedido abrir desde fuera: la campana, o un enlace. */
  pedido: string | null;
  onPedido: () => void;
  /** Hay un apartado abierto o cobrandose encima de la pantalla. */
  onOcupado: (si: boolean) => void;
  onVendido: () => void;
  onAjustes: () => void;
  onVerTienda: (() => void) | null;
  mostrar: Mostrar;
}) {
  const { panel, recargar, ponerPanel, cambiarWeb } = tienda;
  const ahora = useAhora();
  const [busqueda, setBusqueda] = useState('');
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  const [cobrando, setCobrando] = useState<Apartado | null>(null);
  const [abriendo, setAbriendo] = useState(false);

  const { esperan, cerrados, hoy } = useMemo(() => repartir(panel?.apartados ?? [], panel?.ultimos ?? [], ahora), [panel, ahora]);
  const sinCerrar = cobradosAqui(negocioId);

  // Vistos, al irse de aqui y no al llegar: en una tablet que se queda en Stock todo el dia, el nuevo
  // entraria en la lista sin que nadie lo mirase y la campana no diria nada.
  const aLaVista = useRef<string[]>([]);
  aLaVista.current = esperan.map((a) => a.id);
  useFocusEffect(useCallback(() => () => verApartados(aLaVista.current), []));
  useEffect(() => { if (abiertoId) verApartados([abiertoId]); }, [abiertoId]);

  const ocupado = !!abiertoId || !!cobrando;
  useEffect(() => {
    onOcupado(ocupado);
    return () => onOcupado(false);
  }, [ocupado, onOcupado]);

  // Desde la campana puede venir uno mas nuevo que lo que hay en pantalla: antes de decir que no esta, se
  // vuelve a leer.
  const buscando = useRef<string | null>(null);
  useEffect(() => {
    if (!pedido || !panel || buscando.current === pedido) return;
    const esta = (p: typeof panel) => [...p.apartados, ...p.ultimos].some((a) => a.id === pedido);
    if (esta(panel)) { setAbiertoId(pedido); onPedido(); return; }
    buscando.current = pedido;
    void recargar().then((p) => {
      buscando.current = null;
      if (p && esta(p)) setAbiertoId(pedido);
      else mostrar(p ? 'Ese apartado ya se cerró.' : 'No se ha podido abrir el apartado. Prueba otra vez.', { error: !p });
      onPedido();
    });
  }, [pedido, panel, recargar, onPedido, mostrar]);

  const cambiado = useCallback((a: Apartado) => {
    ponerPanel((p) => (p ? conApartado(p, a) : p));
    // Lo que se buscaba era este.
    setBusqueda('');
    window.dispatchEvent(new Event('mecha_avisos_refresh'));
    void recargar();
  }, [ponerPanel, recargar]);

  const cerrarCobro = useCallback(async (a: Apartado, cobro: string) => {
    try {
      await cerrarVendido(negocioId, a.id, cobro);
      cambiado({ ...a, estado: 'vendido', cuando: new Date().toISOString() });
      mostrar(`Cobrado: ${queEs(a)}${a.nombre ? `, de ${a.nombre}` : ''}.`);
    } catch (e) {
      reportarError(e, { origen: 'app', tipo: 'operativo' });
      mostrar(esDeRed(e) ? 'Cobrado. Se apuntará como recogido en cuanto vuelva la conexión.' : fraseDeFallo(e, 'Cobrado, pero no se ha podido cerrar el apartado.'), { error: true });
      void recargar();
    }
    onVendido();
  }, [negocioId, mostrar, onVendido, recargar, cambiado]);

  if (!panel) return null;
  const { ajustes, en_la_web: enLaWeb } = panel;

  const abrirTienda = async () => {
    setAbriendo(true);
    try {
      ponerPanel(await guardarTienda(negocioId, { abierta: true }));
      mostrar('Tienda abierta. Ya se ve en la web.');
    } catch (e) {
      mostrar(fraseDeFallo(e, 'No se ha podido abrir la tienda.'), {
        error: true, accion: e instanceof ErrorTienda && e.codigo === 'sin_portal' ? { etiqueta: 'Ir a Ajustes', onPress: onAjustes } : undefined,
      });
    }
    setAbriendo(false);
  };

  const quitarAgotados = async () => {
    const ids = agotadosEnLaWeb;
    const poner = async (publicado: boolean) => {
      cambiarWeb(ids, { publicado });
      try { await ponerEnLaWeb(negocioId, ids, publicado); return true; } catch (e) {
        cambiarWeb(ids, { publicado: !publicado });
        mostrar(fraseDeFallo(e, 'No se ha podido cambiar.'), { error: true });
        return false;
      }
    };
    if (await poner(false)) {
      mostrar(`${contar(ids.length, 'producto')} fuera de la web.`, { accion: { etiqueta: 'Deshacer', onPress: () => { void poner(true); } } });
    }
  };

  const filtra = busqueda.trim() !== '';
  const visibles = esperan.filter((a) => coincide(a, busqueda));
  const yaNo = filtra ? cerrados.filter((a) => coincide(a, busqueda)) : [];
  const abierto = abiertoId ? [...esperan, ...cerrados].find((a) => a.id === abiertoId) ?? null : null;

  const fila = (a: Apartado) => (
    <Fila
      key={a.id} inicio={<span className="td-codigo">{a.codigo}</span>} titulo={queEs(a)} detalle={a.nombre || 'Sin nombre'}
      cifra={formatEUR(importeDe(a), { decimales: 'auto' })}
      nota={sinCerrar[a.id] ? <span className="td-hoy">Cobrado</span> : <span className={diasHasta(a.hasta, ahora) === 0 ? 'td-hoy' : undefined}>Hasta {cuandoCorto(a.hasta, ahora)}</span>}
      flecha onPress={() => setAbiertoId(a.id)}
    />
  );
  const filaCerrada = (a: Apartado) => (
    <Fila
      key={a.id} inicio={<span className="td-codigo ya">{a.codigo}</span>} titulo={queEs(a)}
      detalle={[porQueNoEspera(a, ahora), a.nombre].filter(Boolean).join(' ')} flecha onPress={() => setAbiertoId(a.id)}
    />
  );

  return (
    <div data-demo="inventario-apartados">
      <Seccion
        titulo="Apartados" nota={esperan.length ? `${formatNumero(esperan.length)}${hoy ? `, ${formatNumero(hoy)} ${hoy === 1 ? 'caduca' : 'caducan'} hoy` : ''}` : undefined}
        accion={gestor ? <Enlace neutro onClick={onAjustes}>Ajustes de la tienda</Enlace> : undefined}
      >
        {!ajustes.abierta ? (
          <div style={{ margin: '4px 0 12px' }}>
            <Aviso
              tono="aviso" titulo="La tienda está cerrada"
              texto={enLaWeb > 0 ? `Tienes ${contar(enLaWeb, 'producto')} para la web. Nadie los ve hasta que la abras.` : 'Nadie puede apartar nada hasta que la abras.'}
              acciones={gestor ? <Boton tipo="tinta" compacto onClick={() => void abrirTienda()} disabled={abriendo}>{abriendo ? 'Abriendo…' : 'Abrir la tienda'}</Boton> : undefined}
            />
          </div>
        ) : null}

        {esperan.length || cerrados.length ? (
          // Con Intro se abre el primero: es un codigo, no hace falta buscarlo en la lista.
          <form className="td-buscar" role="search" onSubmit={(e) => { e.preventDefault(); const primero = visibles[0] ?? yaNo[0]; if (filtra && primero) setAbiertoId(primero.id); }}>
            <Buscador valor={busqueda} onCambio={setBusqueda} placeholder="Código o nombre" etiqueta="Buscar un apartado por su código o por quién es" />
          </form>
        ) : null}

        {visibles.length ? <Lista>{visibles.map(fila)}</Lista> : null}
        {yaNo.length ? <Lista sinLinea={visibles.length > 0}>{yaNo.map(filaCerrada)}</Lista> : null}
        {filtra && !visibles.length && !yaNo.length ? (
          <p className="td-linea">Ningún apartado con «{busqueda.trim()}». Repasa el código con quien lo trae. <Enlace onClick={() => setBusqueda('')}>Verlos todos</Enlace></p>
        ) : null}
        {!filtra && !esperan.length && ajustes.abierta ? (
          <p className="td-linea">
            Nadie tiene nada apartado ahora. {enLaWeb > 0 ? `Hay ${contar(enLaWeb, 'producto')} en tu tienda. ` : 'Aún no has puesto nada en la web. '}
            {onVerTienda && enLaWeb > 0 ? <Enlace onClick={onVerTienda}>Verla</Enlace> : null}
          </p>
        ) : null}

        {!filtra && cerrados.length ? (
          <div className="td-pliegue">
            <Pliegue titulo="Anteriores" nota={cerrados.length === 1 ? 'El último' : `Los últimos ${formatNumero(cerrados.length)}`}>
              <Lista sinLinea>{cerrados.map(filaCerrada)}</Lista>
            </Pliegue>
          </div>
        ) : null}

        {!filtra && gestor && agotadosEnLaWeb.length ? (
          <p className="td-linea">
            {contar(agotadosEnLaWeb.length, 'producto')} sin existencias {agotadosEnLaWeb.length === 1 ? 'sigue' : 'siguen'} en la web, al final y como {agotadosEnLaWeb.length === 1 ? 'agotado' : 'agotados'}. <Enlace onClick={() => void quitarAgotados()}>{agotadosEnLaWeb.length === 1 ? 'Quitarlo' : 'Quitarlos'}</Enlace>
          </p>
        ) : null}
      </Seccion>

      {abierto ? (
        <InspectorApartado
          key={abierto.id} apartado={abierto} ahora={ahora} cobro={sinCerrar[abierto.id] ?? null}
          queda={quedaPara(abierto, abierto.producto_id ? existencias.get(abierto.producto_id) : null, esperan)}
          onCerrar={() => setAbiertoId(null)}
          onCobrar={() => { setAbiertoId(null); setCobrando(abierto); }}
          onApuntar={(cobro) => { setAbiertoId(null); void cerrarCobro(abierto, cobro); }}
          onHecho={(a, texto) => { setAbiertoId(null); mostrar(texto); cambiado(a); }}
          onRechazado={() => { onVendido(); void recargar(); }}
        />
      ) : null}

      {cobrando ? (
        <CobroSheet
          mode="walkin" titulo={`Apartado ${cobrando.codigo}${cobrando.nombre ? `, de ${cobrando.nombre}` : ''}`}
          lineasIniciales={[{
            nombre: cobrando.producto, precio: centimosATexto(cobrando.precio_cents), cantidad: String(cobrando.unidades),
            ref_id: cobrando.producto_id ?? undefined, tipo: 'producto',
          }]}
          clientaInicial={cobrando.cliente_id ? { id: cobrando.cliente_id, nombre: cobrando.nombre ?? '', telefono: cobrando.telefono ?? null } : null}
          onClose={() => setCobrando(null)}
          onSuccess={(cobros) => { setCobrando(null); if (cobros[0]) void cerrarCobro(cobrando, cobros[0]); }}
        />
      ) : null}
    </div>
  );
}

function InspectorApartado({ apartado: a, ahora, cobro, queda, onCerrar, onCobrar, onApuntar, onHecho, onRechazado }: {
  apartado: Apartado;
  ahora: number;
  /** Cobrado en este dispositivo, pero sin que el servidor se haya enterado. */
  cobro: string | null;
  queda: boolean;
  onCerrar: () => void;
  onCobrar: () => void;
  onApuntar: (cobro: string) => void;
  /** Como ha quedado, y que decir. */
  onHecho: (a: Apartado, texto: string) => void;
  /** El servidor dice que no: lo que hay en pantalla se ha quedado viejo. */
  onRechazado: () => void;
}) {
  const [soltar, setSoltar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const enVuelo = useRef(false);
  const espera = a.estado === 'apartado';
  const caduco = a.estado === 'caducado';
  const nombre = (a.nombre ?? '').trim();
  const pila = nombre.split(' ')[0];

  const hacer = async (como: 'soltado' | 'un_dia_mas') => {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setOcupado(true);
    setError('');
    try {
      const hasta = (await cerrarApartado(a.id, como))?.hasta ?? a.hasta;
      if (como === 'soltado') onHecho({ ...a, estado: 'soltado', cuando: new Date().toISOString() }, `${queEs(a)} vuelve a estar a la venta.`);
      else onHecho({ ...a, estado: 'apartado', hasta }, `Guardado hasta ${cuandoEs(hasta, Date.now())}.`);
    } catch (e) {
      setError(fraseDeFallo(e, 'No se ha podido hacer. Prueba otra vez.'));
      if (e instanceof ErrorTienda) onRechazado();
      setSoltar(false);
      setOcupado(false);
    }
    enVuelo.current = false;
  };

  const importe = formatEUR(importeDe(a), { decimales: 'auto' });
  const pie = cobro
    ? <Boton tipo="principal" ancho grande onClick={() => onApuntar(cobro)}>Apuntarlo como recogido</Boton>
    : espera || (caduco && queda) ? (
      <div className="td-acciones">
        <Boton tipo="principal" ancho grande onClick={onCobrar} disabled={ocupado}>Cobrar {importe}</Boton>
        <Boton ancho onClick={() => void hacer('un_dia_mas')} disabled={ocupado} style={espera ? undefined : { gridColumn: '1 / -1' }}>{espera ? 'Un día más' : 'Guardarlo un día más'}</Boton>
        {espera ? <Boton ancho onClick={() => setSoltar(true)} disabled={ocupado}>Soltar</Boton> : null}
      </div>
    ) : undefined;

  return (
    <Hoja titulo={queEs(a)} detalle={nombre ? `Para ${nombre}` : 'Sin nombre'} onCerrar={onCerrar} pie={pie}>
      <div className="td-grande" aria-label={`Código ${a.codigo.split('').join(' ')}`}>{a.codigo}</div>
      {error ? <div style={{ marginBottom: 12 }}><Aviso tono="error" texto={error} /></div> : null}
      {cobro ? <div style={{ marginBottom: 12 }}><Aviso tono="aviso" titulo="Ya está cobrado" texto="Falta apuntarlo como recogido: se cortó la conexión. No lo cobres otra vez." /></div> : null}
      {caduco && !cobro ? (
        <p className="n-parrafo" style={{ marginBottom: 14 }}>
          {porQueNoEspera(a, ahora)} {error ? '' : queda ? 'Está otra vez a la venta y sigue libre.' : 'Ya no queda: se vendió o lo ha apartado otra persona.'}
        </p>
      ) : null}
      {a.estado === 'vendido' || a.estado === 'soltado' ? <p className="n-parrafo" style={{ marginBottom: 14 }}>{porQueNoEspera(a, ahora)}</p> : null}
      <Lista>
        {espera ? <Fila titulo="Se guarda hasta" valor={<span className={diasHasta(a.hasta, ahora) === 0 ? 'td-hoy' : undefined}>{cuandoEs(a.hasta, ahora)}</span>} /> : null}
        <Fila titulo={a.unidades > 1 ? `Precio, ${formatNumero(a.unidades)} unidades` : 'Precio'} valor={importe} />
        {a.telefono ? <Fila titulo="Teléfono" valor={<a className="td-enlace-tel" href={`tel:${a.telefono.replace(/[^\d+]/g, '')}`}>{a.telefono}</a>} /> : null}
        {a.creado_en ? <Fila titulo="Lo apartó" valor={cuandoEs(a.creado_en, ahora)} /> : null}
      </Lista>
      {soltar ? (
        <Dialogo
          titulo={`¿Soltar ${queEs(a)}?`} texto={`Vuelve a estar a la venta y ${pila || 'esa persona'} se queda sin ello. No le llega ningún aviso.`}
          confirmar="Soltar" cancelar="Dejarlo apartado" ocupado={ocupado} onConfirmar={() => void hacer('soltado')} onCancelar={() => setSoltar(false)}
        />
      ) : null}
    </Hoja>
  );
}
