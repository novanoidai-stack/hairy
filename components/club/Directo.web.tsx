// Un codigo que se dice en un directo o en una historia. Quien lo escribe en su club se lleva las fichas, una
// vez por persona, hasta que se acaba el tiempo.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { cuando, fichas, loQueQueda } from '@/lib/club/textos';
import type { CodigoClub, PanelClub } from '@/lib/club/tipos';
import { cambiar, consultaMarca } from '@/lib/club/useClub';
import { limpiarCodigo } from '@/lib/club/vales';
import { contar, formatNumero } from '@/lib/dinero';
import { urlCorta, urlNegocio } from '@/lib/negocio/enlaces';
import { Boton, Campo, Dialogo, Entrada, Fila, Hoja, Lista, Pliegue, Seccion, Selector } from '@/components/numeros/kit.web';
import { entre, fraseDe, irAlFallo, leerEntero, type Acciones } from './comun.web';

const DURA = [
  { horas: 1, texto: '1 hora' }, { horas: 3, texto: '3 horas' }, { horas: 24, texto: '1 día' }, { horas: 72, texto: '3 días' }, { horas: 168, texto: '1 semana' },
];

const usos = (k: CodigoClub) => (k.max_usos === null
  ? contar(k.usos, 'persona lo ha usado', 'personas lo han usado')
  : `lo han usado ${formatNumero(k.usos)} de ${formatNumero(k.max_usos)}`);

export function Directo({ negocioId, panel, gestiona, acciones }: { negocioId: string; panel: PanelClub; gestiona: boolean; acciones: Acciones }) {
  const [nuevo, setNuevo] = useState(false);
  const [camara, setCamara] = useState<CodigoClub | null>(null);
  const [cerrar, setCerrar] = useState<CodigoClub | null>(null);
  // El tiempo que queda se cuenta en pantalla: sin esto, un codigo cerrado seguiria pareciendo abierto.
  const [, repintar] = useState(0);
  useEffect(() => {
    const reloj = setInterval(() => repintar((n) => n + 1), 30_000);
    return () => clearInterval(reloj);
  }, []);

  const vivos = panel.codigos.filter((k) => loQueQueda(k.hasta) !== null);
  const pasados = panel.codigos.filter((k) => loQueQueda(k.hasta) === null);
  if (!gestiona && vivos.length === 0) return null;

  const cerrarlo = () => {
    if (!cerrar) return;
    void acciones.hacer(() => cambiar('club_cerrar_codigo', { p_codigo_id: cerrar.id }, fraseDe('codigo')), 'Código cerrado')
      .then(() => setCerrar(null));
  };

  return (
    <Seccion
      titulo="Código del directo" accion={gestiona ? <Boton onClick={() => setNuevo(true)}>Nuevo código</Boton> : undefined}
      texto={vivos.length === 0 ? 'Dilo en un directo o en una historia. Quien lo escriba en su club se lleva las fichas, una vez por persona.' : undefined}
    >
      {vivos.length > 0 ? (
        <Lista entera>
          {vivos.map((k) => (
            <Fila
              key={k.id} data-codigo={k.codigo} titulo={k.codigo} detalle={`${fichas(k.fichas)}. ${loQueQueda(k.hasta)}, ${usos(k)}.`}
              accion={(
                <span style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                  <Boton aria-label={`Enseñar ${k.codigo} a pantalla completa`} onClick={() => setCamara(k)}>Enseñar</Boton>
                  {gestiona ? <Boton tipo="quieto" aria-label={`Cerrar el código ${k.codigo}`} onClick={() => setCerrar(k)}>Cerrar</Boton> : null}
                </span>
              )}
            />
          ))}
        </Lista>
      ) : null}
      {gestiona && pasados.length > 0 ? (
        <Pliegue titulo="Los del último mes" nota={formatNumero(pasados.length)}>
          <Lista entera sinLinea>
            {pasados.map((k) => <Fila key={k.id} titulo={k.codigo} detalle={`${fichas(k.fichas)}, ${usos(k)}.`} valor={<small>{cuando(k.hasta)}</small>} />)}
          </Lista>
        </Pliegue>
      ) : null}

      {nuevo ? <NuevoCodigo acciones={acciones} onCerrar={() => setNuevo(false)} onHecho={(k) => { setNuevo(false); setCamara(k); }} antes={panel.codigos} /> : null}
      {camara ? <ACamara codigo={camara} negocioId={negocioId} onCerrar={() => setCamara(null)} /> : null}
      {cerrar ? (
        <Dialogo
          titulo={`¿Cierras «${cerrar.codigo}»?`} texto="Deja de valer ahora mismo. Quien ya lo ha usado se queda sus fichas." confirmar="Cerrar el código" cancelar="Dejarlo"
          ocupado={acciones.ocupado} onConfirmar={cerrarlo} onCancelar={() => setCerrar(null)}
        />
      ) : null}
    </Seccion>
  );
}

function NuevoCodigo({ acciones, onCerrar, onHecho, antes }: {
  acciones: Acciones; onCerrar: () => void; onHecho: (k: CodigoClub | null) => void; antes: CodigoClub[];
}) {
  const [texto, setTexto] = useState('');
  const [dan, setDan] = useState('25');
  const [horas, setHoras] = useState(3);
  const [tope, setTope] = useState('');
  const [intentado, setIntentado] = useState(false);

  const limpio = limpiarCodigo(texto);
  const n = leerEntero(dan, 1, 500);
  const max = tope.trim() ? leerEntero(tope, 1, 100_000) : null;
  const errores: Record<string, string> = {};
  if (texto.trim() && (limpio.length < 3 || limpio.length > 16)) errores.texto = 'Entre 3 y 16 letras o números, sin acentos.';
  if (n === null) errores.dan = entre(1, 500);
  if (tope.trim() && max === null) errores.tope = entre(1, 100_000);
  const mal = intentado ? errores : {};

  const crear = () => {
    setIntentado(true);
    if (Object.keys(errores).length > 0) { irAlFallo(); return; }
    let creado: CodigoClub | null = null;
    void acciones.hacer(async () => {
      const panel = await cambiar('club_crear_codigo', { p_codigo: limpio || null, p_fichas: n, p_horas: horas, p_max_usos: max }, fraseDe('codigo'));
      creado = panel.codigos.find((k) => !antes.some((a) => a.id === k.id)) ?? null;
      return panel;
    }).then((bien) => { if (bien) onHecho(creado); });
  };

  return (
    <Hoja
      titulo="Nuevo código" detalle="Vale una vez por persona." onCerrar={onCerrar}
      pie={<Boton tipo="principal" ancho disabled={acciones.ocupado} onClick={crear}>Crear y enseñar</Boton>}
    >
      <Campo etiqueta="Texto" ayuda="Corto y fácil de decir. Vacío, te ponemos cinco letras." error={mal.texto}>
        <Entrada
          value={texto} maxLength={24} placeholder="VIERNES" autoCapitalize="characters" autoComplete="off" spellCheck={false}
          style={{ textTransform: texto ? 'uppercase' : 'none' }} onChange={(e) => setTexto(e.target.value)}
        />
      </Campo>
      <div className="n-rejilla-2">
        <Campo etiqueta="Fichas que da" error={mal.dan}>
          <Entrada inputMode="numeric" value={dan} onChange={(e) => setDan(e.target.value)} />
        </Campo>
        <Campo etiqueta="Cuánto dura">
          <Selector value={horas} onChange={(e) => setHoras(Number(e.target.value))}>
            {DURA.map((d) => <option key={d.horas} value={d.horas}>{d.texto}</option>)}
          </Selector>
        </Campo>
      </div>
      <Campo etiqueta="Para cuántas personas" ayuda="Vacío, para todas las que lo escriban a tiempo." error={mal.tope}>
        <Entrada inputMode="numeric" value={tope} placeholder="Todas" onChange={(e) => setTope(e.target.value)} />
      </Campo>
    </Hoja>
  );
}

/** A pantalla completa, para que se lea en el video. */
function ACamara({ codigo, negocioId, onCerrar }: { codigo: CodigoClub; negocioId: string; onCerrar: () => void }) {
  const { data: marca } = useQuery(consultaMarca(negocioId));
  const marco = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    marco.current?.focus();
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('keydown', tecla); previo?.focus?.(); };
  }, [onCerrar]);

  return createPortal(
    <div ref={marco} className="cl-directo" role="dialog" aria-modal="true" aria-label={`Código ${codigo.codigo}`} tabIndex={-1} style={{ '--letras': codigo.codigo.length } as CSSProperties}>
      <button type="button" className="n-hoja-cerrar" aria-label="Volver" onClick={onCerrar}><Ionicons name="close" size={26} color="currentColor" /></button>
      <p>Escribe esto en tu club y llévate {fichas(codigo.fichas)}</p>
      <strong>{codigo.codigo}</strong>
      {marca ? <p className="n-suave">{urlCorta(urlNegocio(marca, 'club'))}</p> : null}
    </div>,
    document.body,
  );
}
