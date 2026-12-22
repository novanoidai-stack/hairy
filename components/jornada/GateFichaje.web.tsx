/**
 * Aviso (y bloqueo opcional) de fichaje al entrar en la aplicacion.
 *
 * Lo que dice la ley y lo que NO dice: el art. 34.9 ET obliga a la empresa a
 * registrar la jornada, no obliga a que el software se bloquee si no fichas.
 * Por eso esto viene DESACTIVADO de fabrica y tiene dos niveles, que se eligen
 * en Configuracion > Control horario:
 *
 *   · "Recordar fichar al entrar"      -> aviso abajo, no estorba.
 *   · "Exigir fichar para trabajar"    -> pantalla completa hasta fichar.
 *
 * Ni siquiera en el modo estricto se puede tapar "Mi jornada": la persona
 * trabajadora tiene derecho a consultar y descargar su registro de forma
 * inmediata, y ese acceso no se puede condicionar a nada.
 */
import './jornada-gate.css';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { usePathname, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Boton, Enlace, Segmento } from '@/components/numeros/kit.web';
import { IS_DEMO_MODE } from '@/lib/supabase';
import { mensajeDeError } from '@/lib/errores';
import { useIdentidadActiva } from '@/lib/identidadActiva';
import {
  cargarConfigJornada, cargarEstadoJornada, fichar, suscribirFichaje,
  type ConfigJornada, type JornadaEstado, type Modalidad,
} from '@/lib/jornada';
import { local } from '@/lib/negocio/local';

// Dos claves porque son dos cosas: aplazar el bloqueo lo deja en aviso; cerrar el aviso lo quita.
// Van por persona: en una tablet compartida, lo que cierra Susana no se lo cierra a Sonia.
const CLAVE_APLAZADO = 'mecha:gate-fichaje-aplazado';
const CLAVE_CERRADO = 'mecha:gate-fichaje-cerrado';

const clave = (base: string, profesionalId: string | null) => `${base}:${profesionalId ?? 'cuenta'}`;

/** Dura lo que dure la pestana abierta, no mas. */
function marcado(base: string, profesionalId: string | null): boolean {
  try { return sessionStorage.getItem(clave(base, profesionalId)) === '1'; } catch { return false; }
}
function marcar(base: string, profesionalId: string | null) {
  try { sessionStorage.setItem(clave(base, profesionalId), '1'); } catch { /* modo incognito */ }
}

const MODALIDADES: Array<{ valor: Modalidad; etiqueta: string }> = [
  { valor: 'presencial', etiqueta: 'Presencial' },
  { valor: 'remoto', etiqueta: 'Remoto' },
];

export function GateFichaje() {
  const pathname = usePathname();
  // Con acceso compartido la cuenta es la del jefe: quien ficha es quien se ha identificado en la
  // tablet. Sin esto la entrada de todo el equipo se le apuntaba a el.
  const identidad = useIdentidadActiva();
  const profesionalId = identidad?.profesionalId ?? null;
  const idTitulo = useId();

  const [config, setConfig] = useState<ConfigJornada | null>(null);
  const [estado, setEstado] = useState<JornadaEstado | null>(null);
  const [modalidad, setModalidad] = useState<Modalidad>('presencial');
  const [fichando, setFichando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aplazado, setAplazado] = useState(() => marcado(CLAVE_APLAZADO, profesionalId));
  const [cerrado, setCerrado] = useState(() => marcado(CLAVE_CERRADO, profesionalId));

  // Al cambiar de persona en el mostrador salen dos cargas seguidas: gana la ultima.
  const ultimaCarga = useRef(0);

  const refrescar = useCallback(async () => {
    if (IS_DEMO_MODE) return;
    const carga = ++ultimaCarga.current;
    try {
      const cfg = await cargarConfigJornada();
      if (carga !== ultimaCarga.current) return;
      setConfig(cfg);
      if (!cfg?.exigir_fichaje) return;
      const nuevo = await cargarEstadoJornada(profesionalId);
      if (carga === ultimaCarga.current) setEstado(nuevo);
    } catch {
      // Sin sesion o sin salon: el gate simplemente no aparece.
      if (carga === ultimaCarga.current) setConfig(null);
    }
  }, [profesionalId]);

  useEffect(() => {
    // Lo de la persona anterior no vale ni un instante para la que acaba de identificarse.
    setEstado(null);
    setError(null);
    setAplazado(marcado(CLAVE_APLAZADO, profesionalId));
    setCerrado(marcado(CLAVE_CERRADO, profesionalId));
    refrescar();
  }, [profesionalId, refrescar]);

  // Si ficha en Mi jornada, esto se entera. Y la tablet que se queda abierta de un dia para otro
  // vuelve a mirar al encenderse la pantalla.
  useEffect(() => {
    const alVolver = () => { if (document.visibilityState === 'visible') refrescar(); };
    const quitar = suscribirFichaje(refrescar);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      quitar();
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [refrescar]);

  const empezar = async () => {
    setFichando(true);
    setError(null);
    try {
      const r = await fichar('entrada', { modalidad, profesionalId: profesionalId ?? estado?.profesional_id ?? null });
      if (!r?.ok) setError(r?.error || 'No se ha podido registrar la entrada. Inténtalo de nuevo.');
    } catch (e) {
      setError(mensajeDeError(e, 'No se ha podido registrar la entrada. Inténtalo de nuevo.'));
    } finally {
      setFichando(false);
    }
  };

  if (IS_DEMO_MODE) return null;
  if (!config?.exigir_fichaje) return null;
  if (!estado?.vinculado) return null;          // sin ficha de profesional no hay jornada que registrar
  if (estado.estado !== 'fuera') return null;   // ya esta dentro (o en pausa)
  // Con marcas de hoy y fuera, ya ha terminado: decirle que no ha fichado seria mentira.
  if (estado.marcas.length > 0) return null;
  // Mi jornada ya tiene el gesto de fichar, y es la pantalla que nunca se puede tapar.
  if ((pathname || '').includes('mi-jornada')) return null;

  const modalidades = (
    <Segmento opciones={MODALIDADES} valor={modalidad} onCambio={setModalidad} alto etiqueta="Modalidad de la jornada" />
  );

  if (config.bloquear && !aplazado) {
    return (
      <div className="j-gate j-gate-velo">
        <div className="j-gate-tarjeta" role="dialog" aria-modal="true" aria-labelledby={idTitulo}>
          <h2 id={idTitulo}>Empieza tu jornada</h2>
          <p>
            {local('En este salón se registra la jornada antes de ponerse a trabajar. La hora la pone el sistema, y el asiento no se puede cambiar después.')}
          </p>
          <div className="j-gate-modalidad">{modalidades}</div>
          <Boton tipo="principal" grande ancho disabled={fichando} onClick={empezar} autoFocus>
            {fichando ? 'Registrando' : 'Empezar jornada'}
          </Boton>
          {error ? <p className="n-error-texto" role="alert">{error}</p> : null}
          <Enlace
            neutro
            className="j-gate-consultar"
            onClick={() => {
              marcar(CLAVE_APLAZADO, profesionalId);
              setAplazado(true);
              router.push('/mi-jornada');
            }}
          >
            Solo quiero consultar mi registro de jornada
          </Enlace>
        </div>
      </div>
    );
  }

  if (cerrado) return null;

  return (
    <div className="j-gate j-gate-aviso" role="status">
      <button
        type="button" className="j-gate-cerrar" aria-label="Cerrar aviso"
        onClick={() => { marcar(CLAVE_CERRADO, profesionalId); setCerrado(true); }}
      >
        <Ionicons color="currentColor" name="close" size={20} />
      </button>
      <div className="j-gate-texto">
        <strong>Aún no has empezado la jornada</strong>
        <small>La hora la pone el sistema cuando pulses.</small>
      </div>
      <div className="j-gate-acciones">
        {modalidades}
        <Boton tipo="principal" disabled={fichando} onClick={empezar}>
          {fichando ? 'Registrando' : 'Empezar jornada'}
        </Boton>
      </div>
      {error ? <p className="n-error-texto j-gate-error" role="alert">{error}</p> : null}
    </div>
  );
}
