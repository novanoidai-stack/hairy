// Las cinco preguntas. Cada una contesta sobre el borrador y no toca la base de datos:
// eso lo hace Inicio al terminar, en un solo sitio.
import { useEffect, useMemo, useRef, useState } from 'react';
import { aplicarSugerencia, direccionCompleta, telefonoLegible, telefonoValido } from '@/lib/inicio/salon';
import { conTramos, propuestaATramos } from '@/lib/inicio/reposo';
import { cartaDe, tipoProbable, tiposEnOrden } from '@/lib/inicio/plantillas';
import {
  clientaNueva, encontrarPorNombre, fusionarCitas, fusionarClientas, fusionarPersonas, fusionarServicios, LIMITE_EQUIPO,
  nombresDeTexto, personaNueva, porCategoria, servicioNuevo, serviciosSinPrecio,
} from '@/lib/inicio/lectura';
import type { PuertoInicio } from '@/lib/inicio/puerto';
import type { Borrador, CitaBorrador, ClientaBorrador, LecturaDocumento, ServicioBorrador, SugerenciaSalon } from '@/lib/inicio/tipos';
import { BarraTiempo, Cruz, esTactil, Flecha, Iniciales, Leyendo, Pie, SubirArchivo, Titulo, useLectura } from './piezas.web';
import { RejillaHorario } from './RejillaHorario.web';
import { voz } from '@/lib/negocio/voz';
import { local } from '@/lib/negocio/local';

export interface PropsPaso {
  b: Borrador;
  cambiar: (p: Partial<Borrador> | ((b: Borrador) => Partial<Borrador>)) => void;
  seguir: () => void;
  puerto: PuertoInicio;
  textoSeguir: string;
  saludo?: string;
  nombrePila: string;
  privacidadPendiente: boolean;
}

// --- 1. El salon ------------------------------------------------------------

export function PasoSalon({ b, cambiar, seguir, puerto, textoSeguir, saludo, privacidadPendiente }: PropsPaso) {
  const [sugerencias, setSugerencias] = useState<SugerenciaSalon[]>([]);
  const [elegida, setElegida] = useState(false);
  const turno = useRef(0);
  const campo = useRef<HTMLInputElement>(null);
  const nombre = b.salon.nombre;

  // Con teclado de verdad se escribe directamente. En el movil no: abrir el teclado solo
  // taparia la mitad de la primera pantalla antes de haberla visto.
  useEffect(() => { if (!esTactil()) campo.current?.focus(); }, []);

  // La busqueda es una ayuda: si falla o no encuentra, simplemente no aparece nada.
  useEffect(() => {
    const texto = nombre.trim();
    if (elegida || texto.length < 3) { setSugerencias([]); return; }
    const mio = ++turno.current;
    const t = setTimeout(() => {
      puerto.buscarSalon(texto)
        .then((r) => { if (mio === turno.current) setSugerencias(r.slice(0, 4)); })
        .catch(() => { if (mio === turno.current) setSugerencias([]); });
    }, 260);
    return () => clearTimeout(t);
  }, [nombre, elegida, puerto]);

  const salon = (parcial: Partial<Borrador['salon']>) => cambiar((x) => ({ salon: { ...x.salon, ...parcial } }));
  const telefonoMal = !telefonoValido(b.salon.telefono);

  const continuar = () => {
    if (!nombre.trim() || telefonoMal) return;
    cambiar((x) => ({ salon: { ...x.salon, tipo: x.salon.tipo ?? tipoProbable(x.salon.nombre) }, privacidadAceptada: true }));
    seguir();
  };

  return (
    <div className="i-paso" onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') continuar(); }}>
      <Titulo antes={saludo} sinFoco={!esTactil()}>{local('¿Cómo se llama tu salón?')}</Titulo>
      <input
        ref={campo}
        className="i-grande"
        aria-label={local('Nombre del salón')}
        autoComplete="organization"
        placeholder={local('Nombre del salón')}
        value={nombre}
        onChange={(e) => { setElegida(false); salon({ nombre: e.target.value }); }}
      />
      {sugerencias.length > 0 ? (
        <ul className="i-sugerencias" aria-label={local('Salones encontrados')}>
          {sugerencias.map((s) => (
            <li key={`${s.nombre}-${s.direccion}`}>
              <button
                type="button"
                className="i-sugerencia"
                onClick={() => {
                  setElegida(true);
                  setSugerencias([]);
                  cambiar((x) => ({ salon: aplicarSugerencia(x.salon, s) }));
                }}
              >
                <strong>{s.nombre}</strong>
                <small>{direccionCompleta(s) || 'Sin dirección'}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="i-filas">
        <label className="i-fila">
          <span>Dirección</span>
          <input autoComplete="street-address" placeholder="Calle y número" value={b.salon.direccion} onChange={(e) => salon({ direccion: e.target.value })} />
        </label>
        <label className="i-fila">
          <span>Teléfono</span>
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="600 000 000"
            value={telefonoLegible(b.salon.telefono)}
            onChange={(e) => salon({ telefono: e.target.value })}
          />
        </label>
      </div>
      {telefonoMal ? <p className="i-error">Ese teléfono no parece correcto.</p> : null}
      <Pie
        texto={textoSeguir}
        onClick={continuar}
        desactivado={!nombre.trim() || telefonoMal}
        legal={privacidadPendiente ? (
          <>{voz(local('Al seguir aceptas cómo tratamos los datos de tu salón y de tus clientas.'), local('Al seguir aceptas cómo tratamos los datos de tu salón y de tus clientes.'))} <a href="/privacidad.html" target="_blank" rel="noopener">Privacidad</a></>
        ) : undefined}
      />
    </div>
  );
}

// --- 2. El equipo -----------------------------------------------------------

export function PasoEquipo({ b, cambiar, seguir, textoSeguir, nombrePila, saludo }: PropsPaso) {
  const [nuevo, setNuevo] = useState('');
  const entrada = useRef<HTMLInputElement>(null);
  const yo = nombrePila || 'Yo';

  const soloYo = () => {
    cambiar((x) => {
      const quitados = x.personas.filter((p) => !p.esTitular && p.dbId).map((p) => p.dbId as string);
      const titular = x.personas.find((p) => p.esTitular) ?? personaNueva(yo, true);
      return { equipoModo: 'solo', personas: [titular], quitados: { ...x.quitados, personas: [...x.quitados.personas, ...quitados] } };
    });
    seguir();
  };

  const somosMas = () => {
    cambiar((x) => ({
      equipoModo: 'varios',
      personas: x.personas.length ? x.personas : [personaNueva(yo, true)],
    }));
    setTimeout(() => entrada.current?.focus(), 30);
  };

  const anadir = (texto: string) => {
    const nombres = nombresDeTexto(texto);
    if (nombres.length === 0) return;
    cambiar((x) => ({ personas: fusionarPersonas(x.personas, nombres) }));
    setNuevo('');
  };

  const quitar = (id: string) => cambiar((x) => {
    const p = x.personas.find((y) => y.id === id);
    return {
      personas: x.personas.filter((y) => y.id !== id),
      quitados: p?.dbId ? { ...x.quitados, personas: [...x.quitados.personas, p.dbId] } : x.quitados,
    };
  });

  if (b.equipoModo !== 'varios') {
    return (
      <div className="i-paso">
        <Titulo antes={saludo}>{local('¿Quién trabaja en el salón?')}</Titulo>
        <div className="i-opciones">
          <button type="button" className="i-opcion" onClick={soloYo}><strong>Solo yo</strong><Flecha /></button>
          <button type="button" className="i-opcion" onClick={somosMas}><strong>Somos más</strong><Flecha /></button>
        </div>
      </div>
    );
  }

  const lleno = b.personas.length >= LIMITE_EQUIPO;
  const continuar = () => {
    if (nuevo.trim()) anadir(nuevo);
    seguir();
  };

  return (
    <div className="i-paso">
      <Titulo antes={saludo}>{local('¿Quién trabaja en el salón?')}</Titulo>
      <p className="i-nota">Cada persona es una columna de tu agenda.</p>
      <ul className="i-lista">
        {b.personas.map((p) => (
          <li key={p.id} className="i-persona">
            <Iniciales nombre={p.nombre || '?'} />
            <input
              aria-label="Nombre"
              value={p.nombre}
              onChange={(e) => cambiar((x) => ({ personas: x.personas.map((y) => (y.id === p.id ? { ...y, nombre: e.target.value } : y)) }))}
            />
            {p.esTitular ? <small>Tú</small> : null}
            <button type="button" className="i-quitar" aria-label={`Quitar a ${p.nombre}`} onClick={() => quitar(p.id)}><Cruz /></button>
          </li>
        ))}
      </ul>
      {lleno ? (
        <p className="i-pista">Ya sois {LIMITE_EQUIPO}{local(', el máximo por salón. Si necesitas más, escríbenos desde Ayuda.')}</p>
      ) : (
        <input
          ref={entrada}
          className="i-nueva"
          aria-label="Añadir a alguien"
          placeholder="Escribe un nombre y pulsa Intro"
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (nuevo.trim()) anadir(nuevo);
              else if (b.personas.length) continuar();
            }
          }}
          onPaste={(e) => {
            const t = e.clipboardData.getData('text');
            if (/[,;\n]/.test(t)) {
              e.preventDefault();
              anadir(t);
            }
          }}
        />
      )}
      <Pie texto={textoSeguir} onClick={continuar} desactivado={b.personas.length === 0 && !nuevo.trim()} />
    </div>
  );
}

// --- 3. Los servicios -------------------------------------------------------

function FilaServicio({ s, autofoco, onCambio, onQuitar }: {
  s: ServicioBorrador;
  autofoco: boolean;
  onCambio: (x: ServicioBorrador) => void;
  onQuitar: () => void;
}) {
  // El precio se escribe como texto: con un numero, «12,» se convertiria en «12» a mitad.
  const [precio, setPrecio] = useState(s.precio === null ? '' : String(s.precio).replace('.', ','));
  const conReposo = (s.reposo ?? 0) > 0;

  const tramo = (k: 'antes' | 'reposo' | 'despues', v: string) => {
    const n = Math.max(0, Math.min(300, Number(v.replace(/\D/g, '')) || 0));
    const t = { antes: s.antes ?? 0, reposo: s.reposo ?? 0, despues: s.despues ?? 0, [k]: n };
    onCambio({ ...s, ...t, minutos: t.antes + t.reposo + t.despues, reposoOrigen: 'manual' });
  };

  const minutos = (v: string) => {
    const n = Math.min(600, Number(v.replace(/\D/g, '')) || 0);
    if (!conReposo) { onCambio({ ...s, minutos: n }); return; }
    // Al cambiar el total cede el ultimo tramo. Si ya no cabe, el reposo deja de tener sentido.
    const despues = n - (s.antes ?? 0) - (s.reposo ?? 0);
    onCambio(despues >= 0 ? { ...s, minutos: n, despues } : conTramos({ ...s, minutos: n }, null, null));
  };

  const alternarReposo = () => {
    if (conReposo) { onCambio(conTramos(s, null, null)); return; }
    const total = Math.max(s.minutos, 45);
    const antes = Math.round((total * 0.35) / 5) * 5;
    const reposo = Math.round((total * 0.4) / 5) * 5;
    onCambio(conTramos({ ...s, minutos: total }, { antes, reposo, despues: total - antes - reposo }, 'manual'));
  };

  return (
    <li className="i-srv">
      <input
        className="i-srv-nombre"
        aria-label="Nombre del servicio"
        placeholder="Nombre del servicio"
        autoFocus={autofoco}
        value={s.nombre}
        onChange={(e) => onCambio({ ...s, nombre: e.target.value })}
      />
      <label className="i-srv-num">
        <input inputMode="numeric" aria-label={`Minutos de ${s.nombre}`} value={s.minutos || ''} onChange={(e) => minutos(e.target.value)} />
        <span>min</span>
      </label>
      <label className={`i-srv-num${s.precio === null ? ' falta' : ''}`}>
        <input
          inputMode="decimal"
          aria-label={`Precio de ${s.nombre}`}
          value={precio}
          onChange={(e) => {
            const t = e.target.value.replace(/[^\d.,]/g, '');
            setPrecio(t);
            const n = Number(t.replace(',', '.'));
            onCambio({ ...s, precio: t && n > 0 ? n : null });
          }}
        />
        <span>€</span>
      </label>
      <button type="button" className={`i-srv-reposo${conReposo ? ' on' : ''}`} aria-pressed={conReposo} onClick={alternarReposo}>Reposo</button>
      <button type="button" className="i-quitar" aria-label={`Quitar ${s.nombre}`} onClick={onQuitar}><Cruz /></button>
      {conReposo ? (
        <div className="i-tramos">
          <BarraTiempo antes={s.antes ?? 0} reposo={s.reposo ?? 0} despues={s.despues ?? 0} />
          <label><input inputMode="numeric" aria-label="Minutos de trabajo antes del reposo" value={s.antes ?? ''} onChange={(e) => tramo('antes', e.target.value)} /> trabajo</label>
          <label><input inputMode="numeric" aria-label="Minutos de reposo" value={s.reposo ?? ''} onChange={(e) => tramo('reposo', e.target.value)} /> reposo</label>
          <label><input inputMode="numeric" aria-label="Minutos de trabajo después del reposo" value={s.despues ?? ''} onChange={(e) => tramo('despues', e.target.value)} /> trabajo</label>
        </div>
      ) : null}
    </li>
  );
}

function aplicarLectura(x: Borrador, r: LecturaDocumento): Partial<Borrador> {
  return {
    servicios: x.origenServicios === 'plantilla' ? r.servicios.length ? r.servicios : x.servicios : fusionarServicios(x.servicios, r.servicios),
    origenServicios: r.servicios.length ? 'foto' : x.origenServicios,
    personas: x.equipoModo === 'varios' ? fusionarPersonas(x.personas, r.personas) : x.personas,
    clientas: fusionarClientas(x.clientas, r.clientas),
    citas: fusionarCitas(x.citas, r.citas),
  };
}

export function PasoServicios({ b, cambiar, seguir, puerto, textoSeguir, saludo }: PropsPaso) {
  const lectura = useLectura(puerto, 'carta');
  const [avisos, setAvisos] = useState<string[]>([]);
  const [nuevoId, setNuevoId] = useState<string | null>(null);
  const [intento, setIntento] = useState(false);
  const faltan = serviciosSinPrecio(b.servicios.filter((s) => s.nombre.trim()));
  const hayReposo = b.servicios.some((s) => (s.reposo ?? 0) > 0);

  const leerCarta = async (f: File) => {
    const r = await lectura.leer(f);
    if (!r) return;
    setAvisos(r.avisos.slice(0, 2));
    cambiar((x) => aplicarLectura(x, r));
    // La IA afina por detras. Lo que la duena ya haya tocado no se pisa.
    void puerto.afinarReposos(r.servicios).then((propuestas) => {
      if (propuestas.length === 0) return;
      const porId = new Map(propuestas.map((p) => [p.id, p]));
      cambiar((x) => ({
        servicios: x.servicios.map((s) => {
          const p = porId.get(s.id);
          if (!p || s.reposoOrigen === 'manual') return s;
          const t = propuestaATramos(p, s.minutos);
          return t ? conTramos(s, t, 'ia') : s;
        }),
      }));
    });
  };

  const plantilla = (tipo: Borrador['salon']['tipo']) => {
    if (!tipo) return;
    cambiar((x) => ({ servicios: cartaDe(tipo), origenServicios: 'plantilla', salon: { ...x.salon, tipo } }));
  };

  const empezarDeOtraForma = () => {
    setAvisos([]);
    cambiar((x) => ({
      servicios: [],
      origenServicios: null,
      quitados: { ...x.quitados, servicios: [...x.quitados.servicios, ...x.servicios.filter((s) => s.dbId).map((s) => s.dbId as string)] },
    }));
  };

  const anadir = () => {
    const s = servicioNuevo({ categoria: b.servicios.at(-1)?.categoria ?? 'General' });
    setNuevoId(s.id);
    cambiar((x) => ({ servicios: [...x.servicios, s], origenServicios: x.origenServicios ?? 'manual' }));
  };

  const continuar = () => {
    if (faltan > 0) { setIntento(true); return; }
    cambiar((x) => ({ servicios: x.servicios.filter((s) => s.nombre.trim()) }));
    seguir();
  };

  const grupos = useMemo(() => porCategoria(b.servicios), [b.servicios]);

  if (lectura.leyendo) {
    return (
      <div className="i-paso">
        <Titulo antes={saludo}>¿Qué haces y cuánto cobras?</Titulo>
        <Leyendo texto="Leyendo tu carta…" miniatura={lectura.miniatura} onCancelar={lectura.cancelar} />
      </div>
    );
  }

  if (b.servicios.length === 0) {
    return (
      <div className="i-paso">
        <Titulo antes={saludo}>¿Qué haces y cuánto cobras?</Titulo>
        <div className="i-opciones">
          <SubirArchivo
            titulo={esTactil() ? 'Haz una foto a tu carta' : 'Sube una foto de tu carta'}
            detalle={esTactil() ? 'También vale un PDF, un Excel o una captura.' : 'También vale un PDF o un Excel. Puedes soltarlo aquí.'}
            onArchivo={leerCarta}
          />
        </div>
        {lectura.error ? <p className="i-error" role="alert">{lectura.error}</p> : null}
        <p className="i-seccion">O empieza con una carta de ejemplo</p>
        <div className="i-pildoras">
          {tiposEnOrden(b.salon.tipo).map((t) => (
            <button key={t.id} type="button" className="i-pildora" onClick={() => plantilla(t.id)}>{t.nombre}</button>
          ))}
        </div>
        <div className="i-pie">
          <div className="i-mas-linea">
            <button type="button" className="i-enlace" onClick={anadir}>Los escribo yo</button>
            <button type="button" className="i-enlace" onClick={seguir}>Ahora no</button>
          </div>
        </div>
      </div>
    );
  }

  const nombreOrigen = b.origenServicios === 'foto'
    ? `He sacado ${b.servicios.length} servicios. Toca lo que quieras cambiar.`
    : b.origenServicios === 'plantilla' ? 'Precios de ejemplo. Toca lo que quieras cambiar.' : `${b.servicios.length} servicios.`;

  return (
    <div className="i-paso">
      <Titulo antes={saludo}>¿Qué haces y cuánto cobras?</Titulo>
      <div className="i-cabecera-lista">
        <p>{nombreOrigen}</p>
      </div>
      {avisos.map((a) => <p key={a} className="i-aviso">{a}</p>)}
      {grupos.map((g) => (
        <div key={g.categoria}>
          {grupos.length > 1 ? <p className="i-categoria">{g.categoria}</p> : null}
          <ul className="i-lista">
            {g.servicios.map((s) => (
              <FilaServicio
                key={s.id}
                s={s}
                autofoco={s.id === nuevoId}
                onCambio={(n) => cambiar((x) => ({ servicios: x.servicios.map((y) => (y.id === n.id ? n : y)) }))}
                onQuitar={() => cambiar((x) => ({
                  servicios: x.servicios.filter((y) => y.id !== s.id),
                  quitados: s.dbId ? { ...x.quitados, servicios: [...x.quitados.servicios, s.dbId] } : x.quitados,
                }))}
              />
            ))}
          </ul>
        </div>
      ))}
      <div className="i-mas-linea">
        <button type="button" className="i-mas" onClick={anadir}>Añadir servicio</button>
        {/* En un salon que ya tenia carta esto apagaria sus servicios: ahi no se ofrece. */}
        {b.origenServicios !== 'existente' ? (
          <button type="button" className="i-enlace" onClick={empezarDeOtraForma}>Empezar de otra forma</button>
        ) : null}
      </div>
      {hayReposo ? <p className="i-pista">Las rayas son el reposo: en ese hueco te cabe otra cita.</p> : null}
      {intento && faltan > 0 ? (
        <p className="i-error" role="alert">{faltan === 1 ? 'Falta el precio de un servicio.' : `Falta el precio de ${faltan} servicios.`} Ponlo o quítalos.</p>
      ) : null}
      <Pie texto={textoSeguir} onClick={continuar} />
    </div>
  );
}

// --- 4. El horario ----------------------------------------------------------

export function PasoHorario({ b, cambiar, seguir, textoSeguir, saludo }: PropsPaso) {
  return (
    <div className="i-paso">
      <Titulo antes={saludo}>¿Cuándo abres?</Titulo>
      <p className="i-nota">Arrastra para pintar o borrar horas. Toca un día para cerrarlo.</p>
      <RejillaHorario semana={b.horario} onCambio={(horario) => cambiar({ horario, horarioTocado: true })} />
      <Pie
        texto={textoSeguir}
        onClick={() => { cambiar({ horarioTocado: true }); seguir(); }}
        desactivado={!b.horario.some((d) => d.abierto)}
      />
    </div>
  );
}

// --- 5. Las clientas --------------------------------------------------------

const POR_PAGINA = 40;

function FilaClienta({ c, onCambio, onQuitar }: { c: ClientaBorrador; onCambio: (x: ClientaBorrador) => void; onQuitar: () => void }) {
  return (
    <li className="i-persona">
      <input aria-label="Nombre" value={c.nombre} onChange={(e) => onCambio({ ...c, nombre: e.target.value })} />
      <input
        type="tel"
        aria-label={`Teléfono de ${c.nombre}`}
        placeholder="Sin teléfono"
        className="i-telefono"
        value={telefonoLegible(c.telefono)}
        onChange={(e) => onCambio({ ...c, telefono: e.target.value })}
      />
      <button type="button" className="i-quitar" aria-label={`Quitar a ${c.nombre}`} onClick={onQuitar}><Cruz /></button>
    </li>
  );
}

const FECHA = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

function FilaCita({ c, b, onCambio }: { c: CitaBorrador; b: Borrador; onCambio: (x: CitaBorrador) => void }) {
  const servicio = encontrarPorNombre(b.servicios, c.servicio) ?? (b.servicios.length === 1 ? b.servicios[0] : null);
  const fecha = FECHA.format(new Date(`${c.fecha}T12:00:00`));
  return (
    <li className="i-cita">
      <input type="checkbox" aria-label={`Traer la cita de ${c.clienta}`} checked={c.elegida} onChange={(e) => onCambio({ ...c, elegida: e.target.checked })} />
      <strong>{c.clienta}</strong>
      <small>{fecha}, {c.hora}{servicio ? ` · ${servicio.nombre}` : ''}</small>
      {!servicio && b.servicios.length > 0 ? (
        <select aria-label={`Servicio de ${c.clienta}`} value="" onChange={(e) => onCambio({ ...c, servicio: e.target.value })}>
          <option value="">«{c.servicio || 'Sin servicio'}»: elige cuál es</option>
          {b.servicios.map((s) => <option key={s.id} value={s.nombre}>{s.nombre}</option>)}
        </select>
      ) : null}
    </li>
  );
}

export function PasoClientas({ b, cambiar, seguir, puerto, textoSeguir, saludo }: PropsPaso) {
  const lectura = useLectura(puerto, 'clientas');
  const [avisos, setAvisos] = useState<string[]>([]);
  const [visibles, setVisibles] = useState(POR_PAGINA);

  const leer = async (f: File) => {
    const r = await lectura.leer(f);
    if (!r) return;
    setAvisos(r.avisos.slice(0, 2));
    cambiar((x) => ({ ...aplicarLectura(x, r), clientasModo: 'importar' }));
  };

  const titulo = voz('¿Traes a tus clientas?', '¿Traes a tus clientes?');

  if (lectura.leyendo) {
    return (
      <div className="i-paso">
        <Titulo antes={saludo}>{titulo}</Titulo>
        <Leyendo texto="Leyendo…" miniatura={lectura.miniatura} onCancelar={lectura.cancelar} />
      </div>
    );
  }

  if (b.clientas.length === 0 && b.citas.length === 0) {
    return (
      <div className="i-paso">
        <Titulo antes={saludo}>{titulo}</Titulo>
        {b.clientasGuardadas > 0 ? <p className="i-nota">{b.clientasGuardadas} {local('ya están en tu salón.')}</p> : null}
        <div className="i-opciones">
          <SubirArchivo
            titulo={esTactil() ? 'Haz una foto a tu agenda' : 'Sube una foto de tu agenda'}
            detalle="O de la libreta donde apuntas las citas."
            onArchivo={leer}
          />
          <SubirArchivo titulo="Sube un archivo" detalle="Lo que exporta tu programa, o un Excel." onArchivo={leer} />
          <button type="button" className="i-opcion" onClick={() => { cambiar({ clientasModo: 'sin' }); seguir(); }}>
            <span>
              <strong>{voz('Empiezo sin clientas', 'Empiezo sin clientes')}</strong>
              <small>Se guardan solas con cada cita.</small>
            </span>
            <Flecha />
          </button>
        </div>
        {lectura.error ? <p className="i-error" role="alert">{lectura.error}</p> : null}
      </div>
    );
  }

  return (
    <div className="i-paso">
      <Titulo antes={saludo}>{titulo}</Titulo>
      <div className="i-cabecera-lista">
        <p>{b.clientas.length === 1 ? voz('He encontrado una clienta.', 'He encontrado un cliente.') : voz(`He encontrado ${b.clientas.length} clientas.`, `He encontrado ${b.clientas.length} clientes.`)} Revísalas antes de seguir.</p>
      </div>
      {avisos.map((a) => <p key={a} className="i-aviso">{a}</p>)}
      <ul className="i-lista">
        {b.clientas.slice(0, visibles).map((c) => (
          <FilaClienta
            key={c.id}
            c={c}
            onCambio={(n) => cambiar((x) => ({ clientas: x.clientas.map((y) => (y.id === n.id ? n : y)) }))}
            onQuitar={() => cambiar((x) => ({ clientas: x.clientas.filter((y) => y.id !== c.id) }))}
          />
        ))}
      </ul>
      {b.clientas.length > visibles ? (
        <button type="button" className="i-mas" onClick={() => setVisibles((v) => v + POR_PAGINA * 5)}>Ver las {b.clientas.length - visibles} restantes</button>
      ) : null}
      <div className="i-mas-linea">
        <button type="button" className="i-mas" onClick={() => cambiar((x) => ({ clientas: [...x.clientas, clientaNueva()] }))}>{voz('Añadir clienta', 'Añadir cliente')}</button>
      </div>
      {b.citas.length > 0 ? (
        <>
          <p className="i-seccion">{b.citas.length === 1 ? 'Una cita próxima' : `${b.citas.length} citas próximas`}</p>
          <ul className="i-lista">
            {b.citas.map((c) => (
              <FilaCita key={c.id} c={c} b={b} onCambio={(n) => cambiar((x) => ({ citas: x.citas.map((y) => (y.id === n.id ? n : y)) }))} />
            ))}
          </ul>
          <p className="i-pista">No se avisa a nadie al traerlas. El recordatorio de la víspera sí sale.</p>
        </>
      ) : null}
      <Pie
        texto={textoSeguir}
        onClick={() => { cambiar((x) => ({ clientas: x.clientas.filter((c) => c.nombre.trim()) })); seguir(); }}
      />
    </div>
  );
}
