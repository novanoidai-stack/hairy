// Los sobres: que cartas hay, cada cuanto sale cada una y lo que pueden costar.
//
// El servidor reparte por pesos. Aqui no se ensena ninguno: se elige cada cuantos sobres sale una carta y el
// peso lo pone lib/club/sobres.
import { useEffect, useMemo, useRef, useState } from 'react';
import { borrarFoto, subirFoto } from '@/lib/club/foto.web';
import { algunaSinPremio, conPremio, deCada, frecuencias, PESO_MAXIMO, probabilidades, topeDeLosSobres } from '@/lib/club/sobres';
import { fichas } from '@/lib/club/textos';
import type { CartaClub, PanelClub, PremioClub, TipoCarta } from '@/lib/club/tipos';
import { cambiar, FalloClub } from '@/lib/club/useClub';
import { formatEUR, formatNumero } from '@/lib/dinero';
import { prepararFoto } from '@/lib/tienda/prepararFoto.web';
import { Aviso, Boton, Campo, Dialogo, Entrada, Fila, Hoja, Interruptor, Lista, Segmento, Selector } from '@/components/numeros/kit.web';
import { entreComillas } from './Mostrador.web';
import { entre, fraseDe, guardarAjustes, irAlFallo, leerEntero, type Acciones } from './comun.web';

const guardarCarta = (carta: Partial<CartaClub>) => cambiar('club_guardar_carta', { p_carta: carta }, fraseDe('carta'));

/** Lo que cuestan unas cartas: cada cuanto dan premio y lo mas que se puede ir en un mes. */
export function CuentaSobres({ cartas, premios }: { cartas: CartaClub[]; premios: PremioClub[] }) {
  const p = conPremio(cartas, premios);
  const hayOtras = algunaSinPremio(cartas, premios);
  if (p === 0) return <p className="n-t17" style={{ margin: 0 }}>{hayOtras ? 'Ningún sobre trae premio.' : 'Ahora no puede salir ninguna carta, así que no se dan sobres.'}</p>;
  const tope = topeDeLosSobres(cartas, premios);
  // «Como mucho 0 €» solo si de verdad no cuestan nada, no porque falte apuntarlo.
  const hayMaximo = tope.sinTope.length === 0 && (tope.cents > 0 || tope.sinCoste.length === 0);
  return (
    <div data-club="cuenta-sobres">
      <p className="n-t17" style={{ margin: 0 }}>
        Un premio en {deCada(p)}.
        {hayMaximo ? ` Como mucho ${formatEUR(tope.cents, { decimales: 'auto' })} al mes en premios.` : ''}
      </p>
      {!hayOtras ? <p className="n-suave" style={{ margin: '4px 0 0' }}>Solo hay cartas de premio. Con alguna de fichas o de colección, los premios salen menos.</p> : null}
      {tope.sinCoste.length > 0 ? <p className="n-suave" style={{ margin: '4px 0 0' }}>{tope.cents > 0 ? 'No cuenta' : 'Falta poner lo que te cuesta'} {entreComillas(tope.sinCoste)}{tope.cents > 0 ? ': falta poner lo que te cuesta' : ''}.</p> : null}
      {tope.sinTope.length > 0 ? (
        <div style={{ marginTop: 10 }}>
          <Aviso tono="aviso" titulo="Sin tope, no hay máximo" texto={`De ${entreComillas(tope.sinTope)} pueden salir los que toquen. Pon cuántos al mes, en la carta o en el premio.`} />
        </div>
      ) : null}
    </div>
  );
}

function Miniatura({ carta, foto, grande }: { carta: Pick<CartaClub, 'tipo' | 'fichas'>; foto: string | null; grande?: boolean }) {
  return (
    <span className={`cl-carta${grande ? ' grande' : ''}`} aria-hidden>
      {foto ? <img src={foto} alt="" /> : carta.tipo === 'fichas' ? formatNumero(carta.fichas ?? 0) : null}
    </span>
  );
}

export function HojaSobres({ negocioId, panel, acciones, onCerrar }: { negocioId: string; panel: PanelClub; acciones: Acciones; onCerrar: () => void }) {
  const [editando, setEditando] = useState<CartaClub | 'nueva' | null>(null);
  const { cartas, premios, ajustes } = panel;
  const salen = useMemo(() => probabilidades(cartas, premios), [cartas, premios]);
  const coleccion = cartas.filter((c) => c.tipo === 'coleccion' && c.activo);

  if (editando) {
    return (
      <HojaCarta
        key={editando === 'nueva' ? 'nueva' : editando.id} carta={editando === 'nueva' ? null : editando}
        negocioId={negocioId} panel={panel} acciones={acciones} onCerrar={() => setEditando(null)}
      />
    );
  }

  const detalle = (c: CartaClub) => {
    const premio = premios.find((p) => p.id === c.premio_id);
    const que = c.tipo === 'premio' ? `Da «${premio?.nombre ?? 'un premio'}»` : c.tipo === 'coleccion' ? 'De colección' : `Da ${fichas(c.fichas ?? 0)}`;
    if (!c.activo) return `${que}. Apagada.`;
    if (premio && !premio.activo) return `${que}. No sale: ese premio está retirado.`;
    if (premio && premio.al_mes !== null && premio.dados >= premio.al_mes) return `${que}. Este mes ya se han dado todos.`;
    const p = salen.get(c.id) ?? 0;
    return `${que}. ${p > 0 ? `Sale en ${deCada(p)}` : 'No puede salir'}${c.al_mes ? `, hasta ${formatNumero(c.al_mes)} al mes` : ''}.`;
  };

  return (
    <Hoja titulo="Las cartas de los sobres" detalle="Tres por sobre y, como mucho, un premio." tamano="ancha" onCerrar={onCerrar}
      pie={<Boton tipo="principal" ancho onClick={() => setEditando('nueva')}>Nueva carta</Boton>}
    >
      {cartas.length > 0 ? <div style={{ marginBottom: 18 }}><CuentaSobres cartas={cartas} premios={premios} /></div> : (
        <p className="n-parrafo" style={{ marginBottom: 14 }}>Aún no hay ninguna. Empieza por las que dan fichas: son las que más tienen que salir.</p>
      )}
      <div className="cl"><Lista entera>
        {cartas.map((c) => (
          <Fila key={c.id} data-carta={c.nombre} inicio={<Miniatura carta={c} foto={c.imagen_url} />} titulo={c.nombre} detalle={detalle(c)} flecha onPress={() => setEditando(c)} />
        ))}
      </Lista></div>
      {coleccion.length > 0 ? (
        <div style={{ marginTop: 22 }}>
          <Campo
            etiqueta="Premio por completar la colección"
            ayuda={ajustes.coleccion_premio_id
              ? `Uno cada vez que alguien junta ${coleccion.length === 1 ? 'la carta' : `las ${coleccion.length} cartas`}. No tiene tope al mes ni entra en la cuenta de arriba.`
              : 'Sin premio, las cartas se coleccionan y ya está.'}
          >
            <Selector
              value={ajustes.coleccion_premio_id ?? ''} disabled={acciones.ocupado}
              onChange={(e) => { const id = e.target.value || null; void acciones.hacer(() => guardarAjustes({ coleccion_premio_id: id }), 'Guardado'); }}
            >
              <option value="">Ninguno</option>
              {premios.filter((p) => p.activo || p.id === ajustes.coleccion_premio_id).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </Selector>
          </Campo>
        </div>
      ) : null}
    </Hoja>
  );
}

const QUE_ES: Array<{ valor: TipoCarta; etiqueta: string }> = [
  { valor: 'fichas', etiqueta: 'Fichas' }, { valor: 'premio', etiqueta: 'Un premio' }, { valor: 'coleccion', etiqueta: 'De colección' },
];
// Lo que se propone al crearla: lo que cuesta dinero, raro.
const DE_ENTRADA: Record<TipoCarta, number> = { fichas: 1 / 2, coleccion: 1 / 5, premio: 1 / 50 };

function HojaCarta({ carta, negocioId, panel, acciones, onCerrar }: {
  carta: CartaClub | null; negocioId: string; panel: PanelClub; acciones: Acciones; onCerrar: () => void;
}) {
  const { cartas, premios } = panel;
  const elegibles = premios.filter((p) => p.activo || p.id === carta?.premio_id);
  const [tipo, setTipo] = useState<TipoCarta>(carta?.tipo ?? 'fichas');
  const [nombre, setNombre] = useState(carta?.nombre ?? '');
  const [detalle, setDetalle] = useState(carta?.detalle ?? '');
  const [da, setDa] = useState(carta?.fichas ? String(carta.fichas) : '20');
  const [premioId, setPremioId] = useState(carta?.premio_id ?? '');
  const [alMes, setAlMes] = useState(carta?.al_mes == null ? '' : String(carta.al_mes));
  const [puede, setPuede] = useState(carta?.activo ?? true);
  // Cada cuanto se quiere que salga. Null: como ahora.
  const [quiere, setQuiere] = useState<number | null>(carta ? null : DE_ENTRADA.fichas);
  const [foto, setFoto] = useState<{ nueva: Blob | null; vista: string | null }>({ nueva: null, vista: carta?.imagen_url ?? null });
  const [preparando, setPreparando] = useState(false);
  const [malFoto, setMalFoto] = useState('');
  const [intentado, setIntentado] = useState(false);
  const [quitar, setQuitar] = useState(false);
  const fichero = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (foto.vista?.startsWith('blob:')) URL.revokeObjectURL(foto.vista); }, [foto.vista]);

  const premio = premios.find((p) => p.id === premioId);
  const topeEscrito = alMes.trim() ? leerEntero(alMes, 0, 10_000) : null;
  // La carta como quedaria, para contar con ella antes de guardarla.
  const borrador = useMemo<CartaClub>(() => ({
    id: carta?.id ?? 'nueva', nombre, detalle: null, tipo, fichas: null, premio_id: tipo === 'premio' ? premioId || null : null, imagen_url: null,
    peso: carta?.peso ?? 1, al_mes: topeEscrito, activo: puede, orden: 0,
  }), [carta, nombre, tipo, premioId, topeEscrito, puede]);
  const opciones = useMemo(() => frecuencias(cartas, premios, borrador), [cartas, premios, borrador]);
  const otras = cartas.filter((c) => c.id !== borrador.id);
  const deAhora = probabilidades([...otras, { ...borrador, activo: true, al_mes: null }], premios).get(borrador.id) ?? 0;
  const elegida = quiere === null ? null
    : opciones.reduce<(typeof opciones)[number] | null>((mejor, f) => (!mejor || Math.abs(Math.log(f.p / quiere)) < Math.abs(Math.log(mejor.p / quiere)) ? f : mejor), null);
  // Sin nada con que compararla no se elige: la de premio espera con el peso minimo y la otra con el maximo.
  const peso = elegida?.peso ?? carta?.peso ?? (tipo === 'premio' ? 1 : PESO_MAXIMO);
  const escala = elegida?.escala ?? 1;
  const comoQueda = [...otras.map((c) => ({ ...c, peso: c.peso * escala })), { ...borrador, peso }];

  const cambiarTipo = (t: TipoCarta) => {
    setTipo(t);
    if (!carta) { setQuiere(DE_ENTRADA[t]); setAlMes(t === 'premio' ? '5' : ''); }
  };
  const elegirPremio = (id: string) => {
    setPremioId(id);
    if (!nombre.trim()) setNombre((premios.find((p) => p.id === id)?.nombre ?? '').slice(0, 40));
  };

  const elegirFoto = async (archivo: File | undefined) => {
    if (fichero.current) fichero.current.value = '';
    if (!archivo) return;
    setPreparando(true);
    try {
      const nueva = await prepararFoto(archivo);
      setFoto({ nueva, vista: URL.createObjectURL(nueva) });
      setMalFoto('');
    } catch {
      setMalFoto('Este navegador no sabe abrir esa foto. Prueba con otra, en JPG o PNG.');
    } finally {
      setPreparando(false);
    }
  };

  const n = leerEntero(da, 1, 5000);
  const como = nombre.trim() || (tipo === 'fichas' && n !== null ? fichas(n).replace(/\u00a0/g, ' ') : '');
  const errores: Record<string, string> = {};
  if (tipo === 'fichas' && n === null) errores.fichas = entre(1, 5000);
  else if (!como) errores.nombre = 'Ponle un nombre.';
  if (tipo === 'premio' && !premio) errores.premio = 'Elige qué premio da.';
  if (alMes.trim() && topeEscrito === null) errores.al_mes = `${entre(0, 10_000)} Vacío, sin tope.`;
  const mal = intentado ? errores : {};

  const guardar = () => {
    setIntentado(true);
    if (Object.keys(errores).length > 0) { irAlFallo(); return; }

    void acciones.hacer(async () => {
      const subida = foto.nueva ? await subirFoto(negocioId, foto.nueva) : null;
      const imagen = subida ?? foto.vista;
      try {
        if (escala > 1) {
          // Los premios, los ultimos: si se corta a medias saldran menos, no mas.
          const orden = [...otras].sort((a, b) => Number(a.tipo === 'premio') - Number(b.tipo === 'premio'));
          let hechas = 0;
          try {
            for (const c of orden) { await guardarCarta({ id: c.id, peso: c.peso * escala }); hechas++; }
          } catch (e) {
            throw hechas === 0 ? e : new FalloClub('Se ha cortado a medias. Repasa cada cuánto sale cada carta antes de seguir.');
          }
        }
        const panelNuevo = await guardarCarta({
          ...(carta ? { id: carta.id } : {}), nombre: como, detalle: detalle.trim() || null, tipo, peso, al_mes: topeEscrito, activo: puede,
          fichas: tipo === 'fichas' ? n : null, premio_id: tipo === 'premio' ? premioId : null, imagen_url: imagen,
        });
        if (carta?.imagen_url && carta.imagen_url !== imagen) await borrarFoto(negocioId, carta.imagen_url);
        return panelNuevo;
      } catch (e) {
        if (subida) await borrarFoto(negocioId, subida);
        throw e;
      }
    }, carta ? 'Guardada' : 'Carta puesta').then((bien) => { if (bien) onCerrar(); });
  };

  const quitarla = () => {
    if (!carta) return;
    void acciones.hacer(async () => {
      const r = await cambiar('club_quitar_carta', { p_carta_id: carta.id }, fraseDe('carta'));
      await borrarFoto(negocioId, carta.imagen_url);
      return r;
    }, 'Carta quitada').then((bien) => { setQuitar(false); if (bien) onCerrar(); });
  };

  return (
    <>
      <Hoja
        titulo={carta ? carta.nombre : 'Nueva carta'} tamano="ancha" onCerrar={() => { if (quitar) setQuitar(false); else onCerrar(); }}
        pie={(
          <div style={{ display: 'flex', gap: 8 }}>
            {carta ? <Boton tipo="peligro" disabled={acciones.ocupado} onClick={() => setQuitar(true)}>Quitar</Boton> : null}
            <Boton tipo="principal" ancho disabled={acciones.ocupado || preparando} onClick={guardar}>{acciones.ocupado ? 'Guardando…' : 'Guardar'}</Boton>
          </div>
        )}
      >
        <div className="n-campo">
          <span className="n-campo-etiqueta">Qué lleva</span>
          <Segmento etiqueta="Qué lleva" ancho alto valor={tipo} onCambio={cambiarTipo} opciones={QUE_ES} />
        </div>
        {tipo === 'fichas' ? (
          <Campo etiqueta="Cuántas fichas da" error={mal.fichas}>
            <Entrada inputMode="numeric" value={da} onChange={(e) => setDa(e.target.value)} />
          </Campo>
        ) : null}
        {tipo === 'premio' ? (
          <Campo etiqueta="Qué premio" ayuda={elegibles.length === 0 ? 'Pon antes un premio en el mostrador.' : premio && !premio.activo ? 'Ese premio está retirado: mientras lo esté, la carta no sale.' : 'Quien la saca se lleva un vale.'} error={mal.premio}>
            <Selector value={premioId} onChange={(e) => elegirPremio(e.target.value)}>
              <option value="">Elige uno</option>
              {elegibles.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </Selector>
          </Campo>
        ) : null}
        <Campo etiqueta="Nombre" error={mal.nombre}>
          <Entrada value={nombre} maxLength={40} placeholder={tipo === 'fichas' ? `${da || '20'} fichas` : 'El nombre que se lee en la carta'} onChange={(e) => setNombre(e.target.value)} />
        </Campo>
        <Campo etiqueta="Una frase, si quieres">
          <Entrada value={detalle} maxLength={80} onChange={(e) => setDetalle(e.target.value)} />
        </Campo>

        <div className="n-campo">
          <span className="n-campo-etiqueta">Foto</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <Miniatura carta={{ tipo, fichas: n }} foto={foto.vista} grande />
            <div>
              <Boton disabled={preparando} onClick={() => fichero.current?.click()}>{preparando ? 'Abriendo…' : foto.vista ? 'Cambiar la foto' : 'Poner una foto'}</Boton>
              {foto.vista ? <Boton tipo="quieto" onClick={() => setFoto({ nueva: null, vista: null })}>Quitarla</Boton> : null}
              <span className="n-campo-ayuda">En vertical. Llena toda la carta.</span>
            </div>
          </div>
          {malFoto ? <span className="n-campo-ayuda n-error-texto" role="alert">{malFoto}</span> : null}
          <input ref={fichero} type="file" accept="image/*" hidden aria-label="Foto de la carta" onChange={(e) => void elegirFoto(e.target.files?.[0])} />
        </div>

        {opciones.length > 0 ? (
          <Campo etiqueta="Cada cuánto sale">
            <Selector value={elegida ? String(opciones.indexOf(elegida)) : 'ahora'} onChange={(e) => setQuiere(e.target.value === 'ahora' ? null : opciones[Number(e.target.value)].p)}>
              {carta ? <option value="ahora">Como ahora: en {deCada(deAhora)}</option> : null}
              {opciones.map((f, i) => <option key={f.p} value={i}>En {deCada(f.p)}</option>)}
            </Selector>
          </Campo>
        ) : tipo !== 'premio' ? <p className="n-suave" style={{ margin: '0 0 14px' }}>Es la única que no es un premio: sale en todos los sobres.</p> : null}
        <Campo
          etiqueta="Cuántas al mes, como mucho" error={mal.al_mes}
          ayuda={alMes.trim() || tipo !== 'premio' || !premio ? undefined
            : premio.al_mes === null ? 'Sin tope, no hay máximo.' : `Vacío, hasta los ${formatNumero(premio.al_mes)} que hay al mes contando los del mostrador.`}
        >
          <Entrada inputMode="numeric" value={alMes} placeholder="Sin tope" onChange={(e) => setAlMes(e.target.value)} />
        </Campo>
        {carta ? (
          <Fila titulo="Puede salir" detalle="Apagada, se guarda pero no sale." accion={<span className="cl-ajustes"><Interruptor etiqueta="Puede salir" activo={puede} onCambio={setPuede} /></span>} />
        ) : null}
        {/* Tambien con una de fichas: si sale menos, los premios salen mas. */}
        {comoQueda.some((c) => c.tipo === 'premio' && c.premio_id) ? (
          <div style={{ marginTop: 18 }}>
            <p className="n-suave" style={{ margin: '0 0 4px' }}>Así quedan los sobres:</p>
            <CuentaSobres cartas={comoQueda} premios={premios} />
          </div>
        ) : null}
      </Hoja>
      {quitar && carta ? (
        <Dialogo
          titulo={`¿Quitas «${carta.nombre}»?`} confirmar="Quitar" cancelar="Dejarla" peligro ocupado={acciones.ocupado}
          texto={carta.tipo === 'coleccion' ? 'Deja de salir y desaparece de las colecciones, también de quien ya la tiene.' : 'Deja de salir en los sobres. Lo que ya ha dado, dado está.'}
          onConfirmar={quitarla} onCancelar={() => setQuitar(false)}
        />
      ) : null}
    </>
  );
}
