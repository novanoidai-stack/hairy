// «Anadir a la tienda»: se eligen las fotos de golpe, se le pone nombre y precio a cada una y salen todas a
// la web. Es para quien tiene cincuenta cosas distintas delante y el movil en la mano: una ficha por
// producto, una detras de otra, no lo hace nadie.
import './tienda.css';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { contar, formatNumero } from '@/lib/dinero';
import { reportarError } from '@/lib/reportarError';
import { puertosDeSubida } from '@/lib/tienda/datos';
import { prepararFoto } from '@/lib/tienda/prepararFoto.web';
import { almacen, recordarCategoria, ultimaCategoria } from '@/lib/tienda/recordado';
import {
  enTandas, faltasDe, filaNueva, marcadorDe, NOMBRE_MAXIMO, porSubir, seEdita, seEstaCreando, subirFila, textoBoton, UNIDADES_MAXIMAS,
  type FilaSubida,
} from '@/lib/tienda/subida';
import { Boton, Campo, Dialogo, Enlace, Entrada, Hoja, Marca, Paso } from '@/components/numeros/kit.web';

export function AnadirFotos({ negocioId, categorias, viva, cuando, onCerrar }: {
  negocioId: string;
  categorias: string[];
  /** La tienda se ve desde la calle. Si no, se guardan igual, pero nadie los ve todavia. */
  viva: boolean;
  /** Lo que falta para que se vean, detras de «cuando». Null si no falta nada, o si no se sabe. */
  cuando: string | null;
  /** Cuantos se han guardado, aunque se salga a medias. */
  onCerrar: (guardados: number) => void;
}) {
  const [filas, setFilas] = useState<FilaSubida[]>([]);
  const [vistas, setVistas] = useState<Record<string, string>>({});
  const [categoria, setCategoria] = useState(() => ultimaCategoria(almacen(), negocioId));
  const [revisar, setRevisar] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [guardados, setGuardados] = useState(0);
  const [salir, setSalir] = useState(false);
  const [parando, setParando] = useState(false);
  const fotos = useRef(new Map<string, Blob>());
  const enlaces = useRef(new Map<string, string>());
  const lista = useRef<HTMLUListElement | null>(null);
  const galeria = useRef<HTMLInputElement | null>(null);
  const camara = useRef<HTMLInputElement | null>(null);
  const otra = useRef<HTMLInputElement | null>(null);
  const cambiando = useRef<string | null>(null);
  const parar = useRef(false);
  const cerrada = useRef(false);
  const montada = useRef(true);
  const ocupada = useRef(false);

  const m = marcadorDe(filas);
  const sinGuardar = m.total - m.hechas;

  useEffect(() => {
    montada.current = true;
    const abiertos = enlaces.current;
    return () => {
      montada.current = false;
      parar.current = true;
      abiertos.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  // Cerrar la pestana con las fotos escritas y sin guardar es perder un cuarto de hora.
  useEffect(() => {
    if (sinGuardar === 0) return;
    const avisar = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [sinGuardar]);

  const cambiar = useCallback((id: string, cambio: Partial<FilaSubida>) => {
    setFilas((fs) => fs.map((f) => (f.id === id ? { ...f, ...cambio } : f)));
  }, []);

  const soltarVista = (id: string) => {
    const u = enlaces.current.get(id);
    if (u) URL.revokeObjectURL(u);
    enlaces.current.delete(id);
    fotos.current.delete(id);
  };

  const preparar = async (id: string, archivo: File) => {
    try {
      const foto = await prepararFoto(archivo);
      if (!montada.current) return;
      soltarVista(id);
      const u = URL.createObjectURL(foto);
      fotos.current.set(id, foto);
      enlaces.current.set(id, u);
      setVistas((v) => ({ ...v, [id]: u }));
      cambiar(id, { estado: 'lista', error: null });
    } catch {
      if (montada.current) cambiar(id, { estado: 'ilegible', error: null });
    }
  };

  const anadir = async (archivos: FileList | null) => {
    const nuevas = [...(archivos ?? [])].map((archivo) => ({ archivo, fila: filaNueva(crypto.randomUUID()) }));
    if (nuevas.length === 0) return;
    setFilas((fs) => [...fs, ...nuevas.map((n) => n.fila)]);
    setRevisar(false);
    // Con raton se empieza a escribir ya. En un movil abriria el teclado encima de las fotos.
    if (window.matchMedia('(hover: hover)').matches) {
      requestAnimationFrame(() => lista.current?.querySelector<HTMLInputElement>(`[data-fila="${nuevas[0].fila.id}"] input`)?.focus());
    }
    // De una en una: abrir veinte fotos de 12 MB a la vez se come la memoria de un movil.
    for (const n of nuevas) await preparar(n.fila.id, n.archivo);
  };

  const cambiarFoto = async (archivos: FileList | null) => {
    const id = cambiando.current;
    const archivo = archivos?.[0];
    if (!id || !archivo) return;
    // La que hubiera subida es otra foto: se sube esta en su lugar.
    cambiar(id, { estado: 'preparando', foto: null, error: null });
    await preparar(id, archivo);
  };

  const quitar = (id: string) => {
    soltarVista(id);
    setFilas((fs) => fs.filter((f) => f.id !== id));
  };

  const guardar = async () => {
    if (ocupada.current) return;
    const lasQueVan = filas.filter(porSubir);
    const conFalta = lasQueVan.find((f) => seEdita(f) && faltasDe(f));
    if (conFalta) {
      setRevisar(true);
      const campo = faltasDe(conFalta)?.nombre ? 'nombre' : 'precio';
      const donde = lista.current?.querySelector<HTMLInputElement>(`[data-fila="${conFalta.id}"] [data-campo="${campo}"]`);
      donde?.focus();
      donde?.scrollIntoView({ block: 'center' });
      return;
    }
    ocupada.current = true;
    parar.current = false;
    setTrabajando(true);
    const cual = categoria.trim();
    recordarCategoria(almacen(), negocioId, cual);
    const puertos = puertosDeSubida(negocioId, fotos.current);
    let bien = 0;
    try {
      await enTandas(lasQueVan, async (f) => {
        if (!parar.current && await subirFila(f, cual, puertos, (c) => cambiar(f.id, c), () => parar.current)) bien += 1;
      });
    } catch (e) {
      // El fallo de una foto se dice en su fila. Aqui solo llega lo que nadie esperaba.
      reportarError(e, { origen: 'app', tipo: 'operativo' });
    }
    ocupada.current = false;
    // Se ha parado o se ha salido a mitad: de cerrar la hoja ya no se encarga esto.
    if (parar.current) return;
    setTrabajando(false);
    setRevisar(false);
    if (bien === filas.length) { onCerrar(guardados + bien); return; }
    setGuardados((n) => n + bien);
    setFilas((fs) => fs.filter((f) => f.estado !== 'hecha'));
  };

  const cerrar = () => { if (sinGuardar > 0) setSalir(true); else onCerrar(guardados); };

  // Parar no corta lo que ya se esta creando: se espera a que acabe, o saldria a la web despues de irse y sin contarlo.
  const acabando = filas.some(seEstaCreando);
  useEffect(() => {
    if (!parando || acabando || cerrada.current) return;
    cerrada.current = true;
    onCerrar(guardados + m.hechas);
  }, [parando, acabando, guardados, m.hechas, onCerrar]);

  // El «siguiente» del teclado salta de casilla en casilla, sin volver a tocar la pantalla.
  const siguiente = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement) || !e.target.dataset.campo) return;
    e.preventDefault();
    const campos = [...(lista.current?.querySelectorAll<HTMLInputElement>('input[data-campo]:not(:disabled)') ?? [])];
    const proximo = campos[campos.indexOf(e.target) + 1];
    if (proximo) proximo.focus(); else e.target.blur();
  };

  const faltan = useMemo(() => (revisar ? filas.filter((f) => porSubir(f) && seEdita(f) && faltasDe(f)).length : 0), [revisar, filas]);
  const nota = faltan > 0
    ? `${faltan === 1 ? 'A una le falta' : `A ${formatNumero(faltan)} les falta`} el nombre o el precio.`
    : guardados > 0
      ? `${contar(guardados, 'producto')} ${guardados === 1 ? 'guardado' : 'guardados'}. ${m.fallidas === 1 ? 'Uno se ha quedado a medias.' : m.fallidas > 1 ? `${formatNumero(m.fallidas)} se han quedado a medias.` : 'Falta lo de esta lista.'}`
      : cuando ? `Se guardan, y se verán cuando ${cuando}.` : null;

  return (
    <Hoja
      titulo="Añadir a la tienda" alta tamano="ancha" onCerrar={cerrar}
      pie={filas.length ? (
        <>
          {nota ? <p className={`td-pie-nota${faltan ? ' error' : ''}`} role={faltan ? 'alert' : 'status'}>{nota}</p> : null}
          <Boton tipo="principal" ancho grande onClick={() => void guardar()} disabled={trabajando || m.preparando > 0 || m.listas + m.fallidas === 0}>
            {textoBoton(m, trabajando, viva)}
          </Boton>
        </>
      ) : undefined}
    >
      {filas.length === 0 ? (
        <p className="n-parrafo">
          Elige todas las fotos de una vez. Luego le pones nombre y precio a cada una, y salen juntas a tu tienda.
        </p>
      ) : (
        <>
          <Campo etiqueta="Categoría, la misma para todas">
            <Entrada
              value={categoria} onChange={(e) => setCategoria(e.target.value)} list="td-categorias" placeholder="General"
              maxLength={60} disabled={trabajando} autoComplete="off"
            />
          </Campo>
          <datalist id="td-categorias">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
          {/* El teclado se escucha arriba: son dos casillas por foto y puede haber cincuenta. */}
          <ul className="td-fotos" ref={lista} onKeyDown={siguiente}>
            {filas.map((f, i) => (
              <FilaFoto
                key={f.id} fila={f} numero={i + 1} vista={vistas[f.id]} revisar={revisar} trabajando={trabajando} viva={viva}
                onCambio={(c) => cambiar(f.id, c)} onQuitar={() => quitar(f.id)}
                onOtraFoto={() => { cambiando.current = f.id; otra.current?.click(); }}
              />
            ))}
          </ul>
        </>
      )}

      <div className="td-elegir">
        <Boton tipo={filas.length ? 'secundario' : 'principal'} grande={!filas.length} disabled={trabajando} onClick={() => galeria.current?.click()}>
          {filas.length ? 'Añadir más fotos' : 'Elegir fotos'}
        </Boton>
        <Boton className="td-camara" grande={!filas.length} disabled={trabajando} onClick={() => camara.current?.click()}>
          {filas.length ? 'Hacer otra foto' : 'Hacer una foto'}
        </Boton>
      </div>
      <input ref={galeria} type="file" accept="image/*" multiple hidden onChange={(e) => { void anadir(e.target.files); e.target.value = ''; }} />
      <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void anadir(e.target.files); e.target.value = ''; }} />
      <input ref={otra} type="file" accept="image/*" hidden onChange={(e) => { void cambiarFoto(e.target.files); e.target.value = ''; }} />

      {salir ? (
        <Dialogo
          titulo={parando ? 'Parando la subida' : trabajando ? '¿Parar la subida?' : '¿Salir sin guardar?'}
          texto={parando
            ? 'Se está guardando lo que ya estaba a medias. Al acabar, se cierra.'
            : trabajando
              ? 'Lo que ya ha subido se queda guardado. El resto se pierde.'
              : `${sinGuardar === 1 ? 'Hay una foto' : `Hay ${formatNumero(sinGuardar)} fotos`} sin guardar, con lo que hayas escrito.`}
          confirmar={parando ? 'Parando…' : trabajando ? 'Parar y salir' : 'Salir sin guardar'} cancelar="Seguir" peligro ocupado={parando}
          onConfirmar={() => { parar.current = true; if (acabando) setParando(true); else onCerrar(guardados + m.hechas); }} onCancelar={() => { if (!parando) setSalir(false); }}
        />
      ) : null}
    </Hoja>
  );
}

function FilaFoto({ fila: f, numero, vista, revisar, trabajando, viva, onCambio, onQuitar, onOtraFoto }: {
  fila: FilaSubida;
  numero: number;
  vista: string | undefined;
  revisar: boolean;
  trabajando: boolean;
  viva: boolean;
  onCambio: (cambio: Partial<FilaSubida>) => void;
  onQuitar: () => void;
  onOtraFoto: () => void;
}) {
  const editable = seEdita(f) && !trabajando;
  const faltas = revisar && seEdita(f) ? faltasDe(f) : null;
  const cual = f.nombre.trim() || `la foto ${numero}`;
  return (
    <li className="td-foto" data-fila={f.id} data-estado={f.estado}>
      <button type="button" className={`td-mini${f.estado === 'preparando' ? ' espera' : ''}`} disabled={!editable || f.estado === 'preparando'} onClick={onOtraFoto} aria-label={`Cambiar ${cual}`} title="Cambiar la foto">
        {vista ? <img src={vista} alt="" decoding="async" /> : f.estado === 'ilegible' ? <Ionicons name="image-outline" size={22} color="currentColor" /> : null}
      </button>
      <div className="td-foto-datos">
        <div className="td-foto-linea">
          <Entrada
            data-campo="nombre" value={f.nombre} onChange={(e) => onCambio({ nombre: e.target.value })} placeholder="Nombre" aria-label={`Nombre de la foto ${numero}`}
            maxLength={NOMBRE_MAXIMO} aria-invalid={!!faltas?.nombre} enterKeyHint="next" autoComplete="off" disabled={!editable}
          />
          {/* Lo que se ha quedado a medias no se corrige, pero si se puede dejar estar. */}
          <button type="button" className="td-quitar" aria-label={`Quitar ${cual}`} title="Quitar" disabled={trabajando} onClick={onQuitar}>
            <Ionicons name="close" size={20} color="currentColor" />
          </button>
        </div>
        <div className="td-foto-linea">
          <span className="td-precio">
            <Entrada
              data-campo="precio" importe value={f.precio} onChange={(e) => onCambio({ precio: e.target.value.replace(/[^\d.,]/g, '') })} placeholder="Precio" aria-label={`Precio de ${cual}`}
              aria-invalid={!!faltas?.precio} enterKeyHint="next" autoComplete="off" disabled={!editable}
            />
            <i aria-hidden>€</i>
          </span>
          <fieldset className="td-unidades" disabled={!editable}>
            <Paso valor={f.unidades} onCambio={(n) => onCambio({ unidades: n })} minimo={1} maximo={UNIDADES_MAXIMAS} etiqueta={`unidades de ${cual}`} />
          </fieldset>
        </div>
        {faltas ? <p className="td-foto-nota error">{[faltas.nombre, faltas.precio].filter(Boolean).join(' ')}</p> : null}
        {f.estado === 'fallo' ? <p className="td-foto-nota error" role="alert">{f.error}</p> : null}
        {f.estado === 'subiendo' ? <p className="td-foto-nota">Subiendo…</p> : null}
        {f.estado === 'hecha' ? <p className="td-foto-nota"><Marca tono="bien">{viva ? 'En la web' : 'Guardado'}</Marca></p> : null}
        {f.estado === 'ilegible' ? (
          <p className="td-foto-nota error">
            Este navegador no puede abrir esa foto. Guárdala como JPG y <Enlace onClick={onOtraFoto}>elígela otra vez</Enlace>.
          </p>
        ) : null}
      </div>
    </li>
  );
}
