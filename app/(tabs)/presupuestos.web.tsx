// Presupuestos. La lista dice que hay que hacer con cada uno, con lo importante arriba. Crear es
// quien, que y cuanto. La logica de estados vive en lib/presupuestosEstado.ts, con tests.
import '@/components/presupuestos/presupuestos.css';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { withPlanGate } from '@/components/PlanGateOverlay';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';
import { supabase } from '@/lib/supabase';
import { getUserProfile, type UserProfile } from '@/lib/auth';
import { contar, formatEUR, formatNumero, formatPct } from '@/lib/dinero';
import { mensajeDeError } from '@/lib/errores';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { manualPresupuestos } from '@/lib/manuals/presupuestos';
import {
  actualizarPresupuesto, cargarConceptos, cargarPresupuestos,
  type Concepto, type Presupuesto, type PresupuestoLinea,
} from '@/lib/presupuestos';
import {
  fraseSituacion, ORDEN_SITUACIONES, resumenPresupuestos, situacionDe, TITULO_SITUACION, type Situacion,
} from '@/lib/presupuestosEstado';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { CobroSheet } from '@/components/pos/CobroSheet';
import {
  Aviso, Boton, Buscador, Cabecera, Cargando, Cifra, Cifras, Marca, Pagina, Pliegue, Segmento, useBreve, Vacio,
} from '@/components/numeros/kit.web';
import { CitaDesdePresupuesto } from '@/components/presupuestos/CitaDesdePresupuesto.web';
import { EditorPresupuesto, type Prof, type Serv } from '@/components/presupuestos/EditorPresupuesto.web';
import { InspectorPresupuesto, type CitaEnlazada, type SalonPdf } from '@/components/presupuestos/InspectorPresupuesto.web';
import { local } from '@/lib/negocio/local';

type Filtro = 'todo' | 'enviar' | 'esperando' | 'aceptados' | 'cerrados';

const SITUACIONES_FILTRO: Record<Filtro, Situacion[]> = {
  todo: ORDEN_SITUACIONES,
  enviar: ['por_enviar'],
  esperando: ['sin_respuesta', 'esperando'],
  aceptados: ['por_cobrar', 'por_citar'],
  cerrados: ['caducado', 'cobrado', 'rechazado'],
};
const CERRADAS: Situacion[] = ['cobrado', 'rechazado'];

interface Conversacion { id: string; presupuesto_id: string; leido_at: string | null; }
interface Item { p: Presupuesto; situacion: Situacion; }

function PresupuestosScreen() {
  const router = useRouter();
  const { isMobile } = useResponsive();
  const { mostrar, nodo: breve } = useBreve();
  const avisar = useCallback((texto: string, error?: boolean) => mostrar(texto, { error }), [mostrar]);

  const [perfil, setPerfil] = useState<UserProfile | null>(null);
  const [salon, setSalon] = useState<SalonPdf>({ nombre: local('Salón'), color: '#D83A00', direccion: null, telefono: null });
  const [presupuestos, setPresupuestos] = useState<Presupuesto[]>([]);
  const [profesionales, setProfesionales] = useState<Prof[]>([]);
  const [servicios, setServicios] = useState<Serv[]>([]);
  const [conceptos, setConceptos] = useState<Concepto[]>([]);
  const [citas, setCitas] = useState<Map<string, CitaEnlazada>>(new Map());
  const [conversaciones, setConversaciones] = useState<Map<string, Conversacion>>(new Map());
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [ahora, setAhora] = useState(() => Date.now());

  const [filtro, setFiltro] = useState<Filtro>('todo');
  const [busqueda, setBusqueda] = useState('');
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ inicial: Presupuesto | null } | null>(null);
  const [cobrando, setCobrando] = useState<Presupuesto | null>(null);
  const [citando, setCitando] = useState<{ p: Presupuesto; lineas: PresupuestoLinea[] } | null>(null);
  const [manual, setManual] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const yo = await getUserProfile();
      setPerfil(yo);
      if (!yo?.negocio_id) return;
      const negocio = yo.negocio_id;
      const [lista, profs, srvs, portal, concs, convs] = await Promise.all([
        cargarPresupuestos(negocio),
        supabase.from('profesionales').select('id, nombre').eq('negocio_id', negocio).eq('activo', true).order('nombre'),
        supabase.from('servicios').select('id, nombre, precio, duracion_activa_min').eq('negocio_id', negocio).eq('activo', true).order('nombre'),
        supabase.from('negocio_portal').select('nombre_publico, color_acento, direccion, telefono').eq('negocio_id', negocio).maybeSingle(),
        cargarConceptos(negocio),
        supabase.from('conversaciones').select('id, presupuesto_id, leido_at').eq('negocio_id', negocio).not('presupuesto_id', 'is', null).order('ultimo_mensaje_at', { ascending: false }).range(0, 999),
      ]);
      setPresupuestos(lista);
      setProfesionales((profs.data ?? []) as Prof[]);
      setServicios((srvs.data ?? []) as Serv[]);
      setConceptos(concs);
      setConversaciones(new Map(((convs.data ?? []) as Conversacion[]).map((c) => [c.presupuesto_id, c])));
      const pt = portal.data;
      setSalon({
        nombre: pt?.nombre_publico || yo.nombre_negocio || local('Salón'),
        color: pt?.color_acento && /^#?[0-9a-f]{6}$/i.test(pt.color_acento) ? (pt.color_acento.startsWith('#') ? pt.color_acento : `#${pt.color_acento}`) : '#D83A00',
        direccion: pt?.direccion ?? null, telefono: pt?.telefono ?? null,
      });
      const ids = [...new Set(lista.map((p) => p.cita_id).filter(Boolean))] as string[];
      if (ids.length) {
        const { data } = await supabase.from('citas').select('id, inicio, estado, cobrada').in('id', ids.slice(0, 500));
        setCitas(new Map(((data ?? []) as CitaEnlazada[]).map((c) => [c.id, c])));
      } else {
        setCitas(new Map());
      }
      setAhora(Date.now());
      setError('');
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  // Cobrar es de propietario y direccion, como en Caja.
  const gestor = perfil?.role === 'owner' || perfil?.role === 'admin';

  const items = useMemo<Item[]>(() => presupuestos.map((p) => ({
    p, situacion: situacionDe(p, ahora, p.cita_id ? !!citas.get(p.cita_id)?.cobrada : false),
  })), [presupuestos, ahora, citas]);
  const resumen = useMemo(() => resumenPresupuestos(items), [items]);

  const grupos = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const encaja = ({ p }: Item) => !q
      || (p.contacto_nombre ?? '').toLowerCase().includes(q) || String(p.numero).includes(q) || (p.titulo ?? '').toLowerCase().includes(q);
    return SITUACIONES_FILTRO[filtro]
      .map((situacion) => ({ situacion, lista: items.filter((i) => i.situacion === situacion && encaja(i)) }))
      .filter((g) => g.lista.length > 0);
  }, [items, filtro, busqueda]);

  const abierto = abiertoId ? items.find((i) => i.p.id === abiertoId) ?? null : null;

  const accionFila = ({ p, situacion }: Item) => {
    const abrir = () => setAbiertoId(p.id);
    if (situacion === 'por_enviar') return <Boton compacto onClick={abrir}>Enviar</Boton>;
    if (situacion === 'sin_respuesta') return <Boton compacto onClick={abrir}>Reenviar</Boton>;
    if (situacion === 'por_citar') return <Boton compacto onClick={abrir}>Dar cita</Boton>;
    if (situacion === 'por_cobrar' && gestor) return <Boton compacto tipo="tinta" onClick={() => setCobrando(p)}>Cobrar {formatEUR(p.total_cents, { decimales: 'auto' })}</Boton>;
    if (situacion === 'caducado') return <Boton compacto onClick={abrir}>Renovar</Boton>;
    return null;
  };

  const fila = (i: Item) => {
    const { p, situacion } = i;
    const conversacion = conversaciones.get(p.id);
    return (
      <div className="p-fila" key={p.id}>
        <button type="button" className="p-abrir" onClick={() => setAbiertoId(p.id)}>
          <span className="n-fila-principal">
            <span className="n-fila-titulo">{p.contacto_nombre || 'Sin nombre'}</span>
            <span className="n-fila-detalle">P-{p.numero}{p.titulo ? ` · ${p.titulo}` : ''} · {fraseSituacion(p, situacion, ahora)}</span>
          </span>
          {conversacion && !conversacion.leido_at ? <Marca tono="acento">Te ha escrito</Marca> : null}
          <span className="n-fila-valor">{formatEUR(p.total_cents, { decimales: 'auto' })}</span>
        </button>
        {accionFila(i)}
      </div>
    );
  };

  const pedirCita = (p: Presupuesto, lineas: PresupuestoLinea[]) => {
    setAbiertoId(null);
    setCitando({ p, lineas });
  };
  const servicioDe = (lineas: PresupuestoLinea[]) => {
    const nombres = new Set(lineas.map((l) => l.nombre.trim().toLowerCase()));
    return servicios.find((s) => nombres.has(s.nombre.trim().toLowerCase()))?.id ?? null;
  };

  return (
    <Pagina>
      <Cabecera
        titulo="Presupuestos"
        atras={{ etiqueta: 'Caja', onPress: () => router.replace('/(tabs)/caja' as never) }}
        acciones={(
          <>
            <Boton tipo="quieto" aria-label="Manual de esta pantalla" title="Manual de esta pantalla" onClick={() => setManual(true)}>
              <Ionicons color="currentColor" name="help-circle-outline" size={20} />
            </Boton>
            <Boton tipo="principal" onClick={() => setEditor({ inicial: null })}>Nuevo presupuesto</Boton>
          </>
        )}
      />

      {error ? (
        <div style={{ marginBottom: 20 }}>
          <Aviso tono="error" titulo="No se han podido cargar los presupuestos" texto={error} acciones={<Boton compacto onClick={() => { setCargando(true); cargar(); }}>Reintentar</Boton>} />
        </div>
      ) : null}

      {cargando ? <Cargando lineas={7} /> : presupuestos.length === 0 && !error ? (
        <Vacio titulo="Aún no hay presupuestos">
          <p className="n-parrafo">Para los trabajos grandes: dices quién, qué y cuánto, se lo mandas y lo acepta desde su móvil.</p>
        </Vacio>
      ) : (
        <>
          <Cifras>
            <Cifra grande etiqueta="Abiertos" valor={formatEUR(resumen.abiertosCents, { decimales: 'auto' })} nota={contar(resumen.abiertos, 'presupuesto')} />
            <Cifra grande etiqueta="Aceptados sin cobrar" valor={formatEUR(resumen.aceptadosCents, { decimales: 'auto' })} nota={contar(resumen.aceptados, 'presupuesto')} />
            <Cifra
              grande etiqueta="Se aceptan" valor={resumen.tasa == null ? '—' : formatPct(resumen.tasa)}
              nota={resumen.decididos > 0 ? `${formatNumero(resumen.ganados)} de ${formatNumero(resumen.decididos)} decididos` : 'Aún ninguno decidido'}
            />
          </Cifras>

          <div className="p-barra">
            <div data-demo="presupuestos-estados" style={{ maxWidth: '100%' }}>
              <Segmento
                etiqueta="Qué mostrar" valor={filtro} onCambio={setFiltro}
                opciones={[
                  { valor: 'todo', etiqueta: 'Todo' }, { valor: 'enviar', etiqueta: 'Por enviar' }, { valor: 'esperando', etiqueta: 'Esperando' },
                  { valor: 'aceptados', etiqueta: 'Aceptados' }, { valor: 'cerrados', etiqueta: 'Cerrados' },
                ]}
              />
            </div>
            <Buscador valor={busqueda} onCambio={setBusqueda} placeholder="Buscar por nombre, número o título" />
          </div>

          <div data-demo="presupuestos-lista">
            {grupos.length === 0 ? <Vacio titulo="Nada por aquí">Prueba con otro filtro.</Vacio> : grupos.map(({ situacion, lista }) => {
              const total = lista.reduce((s, i) => s + i.p.total_cents, 0);
              if (filtro === 'todo' && CERRADAS.includes(situacion)) {
                return (
                  <Pliegue key={situacion} titulo={TITULO_SITUACION[situacion]} nota={`${formatNumero(lista.length)} · ${formatEUR(total, { decimales: 'auto' })}`}>
                    <div className="n-lista">{lista.map(fila)}</div>
                  </Pliegue>
                );
              }
              return (
                <div key={situacion}>
                  <p className="p-grupo"><span>{TITULO_SITUACION[situacion]}</span><small>{formatEUR(total, { decimales: 'auto' })}</small></p>
                  <div className="n-lista">{lista.map(fila)}</div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {abierto ? (
        <InspectorPresupuesto
          key={abierto.p.id} p={abierto.p} situacion={abierto.situacion} ahora={ahora} salon={salon} gestor={gestor}
          cita={abierto.p.cita_id ? citas.get(abierto.p.cita_id) ?? null : null}
          conversacionId={conversaciones.get(abierto.p.id)?.id ?? null}
          onCerrar={() => setAbiertoId(null)} onCambio={cargar} avisar={avisar}
          onEditar={(lineas) => { setAbiertoId(null); setEditor({ inicial: { ...abierto.p, lineas } }); }}
          onCita={(lineas) => pedirCita(abierto.p, lineas)}
          onCobrar={() => { setAbiertoId(null); setCobrando(abierto.p); }}
        />
      ) : null}

      {editor && perfil?.negocio_id ? (
        <EditorPresupuesto
          negocioId={perfil.negocio_id} profesionales={profesionales} servicios={servicios} conceptos={conceptos} inicial={editor.inicial}
          onCerrar={() => setEditor(null)}
          onGuardado={(p) => { setEditor(null); avisar('Presupuesto guardado.'); cargar().then(() => setAbiertoId(p.id)); }}
        />
      ) : null}

      {citando ? (
        <CitaDesdePresupuesto
          clienteId={citando.p.cliente_id} profesionalId={citando.p.profesional_id} servicioId={servicioDe(citando.lineas)}
          notas={`Presupuesto P-${citando.p.numero}${citando.p.titulo ? `: ${citando.p.titulo}` : ''}`}
          onCerrar={() => setCitando(null)}
          onCreada={(citaId) => {
            const id = citando.p.id;
            setCitando(null);
            // Enlazada, cobrar el presupuesto marca la cita como cobrada y no se cobra dos veces.
            actualizarPresupuesto(id, { cita_id: citaId })
              .then(() => { avisar('Cita creada y enlazada al presupuesto.'); return cargar(); })
              .then(() => setAbiertoId(id))
              .catch((e) => avisar(mensajeDeError(e), true));
          }}
        />
      ) : null}

      {cobrando && gestor ? (
        <CobroSheet
          mode="presupuesto" presupuestoId={cobrando.id} pendienteCents={cobrando.total_cents}
          titulo={`Cobrar presupuesto P-${cobrando.numero}`} subtitulo={cobrando.contacto_nombre || undefined}
          onClose={(dudoso) => { setCobrando(null); if (dudoso) cargar(); }}
          onSuccess={() => { setCobrando(null); avisar('Presupuesto cobrado.'); cargar(); }}
        />
      ) : null}

      {manual ? <ManualPanel content={manualPresupuestos} isMobile={isMobile} onClose={() => setManual(false)} /> : null}
      {breve}
    </Pagina>
  );
}

export default withPlanGate(withClientDataGate(PresupuestosScreen, 'Presupuestos'), 'presupuestos');
