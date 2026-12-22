// Clientes: maestro y detalle. A la izquierda la lista; a la derecha la ficha o, si no hay ninguna
// abierta, a quien escribir hoy. En movil son dos paginas.
//
// La logica vive en lib/clientes/ (pura, con tests) y lib/datos/. Las piezas, en components/clientes/.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { withClientDataGate } from '@/components/PrivacyGateOverlay';
import { Boton, Estilos, Menu, ProveedorTostadas, useTostada } from '@/components/clientes/kit.web';
import { DemoSpotlight } from '@/components/ui/DemoSpotlight';
import { ManualPanel } from '@/components/manuals/ManualPanel.web';
import { FichaCliente } from '@/components/clientes/ficha/FichaCliente.web';
import { ClienteHoja } from '@/components/clientes/hojas/ClienteHoja.web';
import { EscribirHoja, type PropuestaEscribir } from '@/components/clientes/hojas/EscribirHoja.web';
import { ImportarHoja } from '@/components/clientes/hojas/ImportarHoja.web';
import { ListaClientes } from '@/components/clientes/ListaClientes.web';
import { NavClientes } from '@/components/clientes/NavClientes.web';
import { PanelHoy } from '@/components/clientes/PanelHoy.web';
import { useCalendarRefresh } from '@/lib/calendarContext';
import { contarFiltros, enriquecer, filtroDesdeUrl, type ClienteCartera, type FiltroId } from '@/lib/clientes/cartera';
import { construirRecordatorios, paraHoy } from '@/lib/clientes/recordatorios';
import { useCartera } from '@/lib/datos/cartera';
import { listarProfesionales, listarServicios } from '@/lib/datos/catalogo';
import { useContactos } from '@/lib/datos/contactos';
import { useSlugPortal } from '@/lib/datos/huecos';
import { claves, FRESCURA } from '@/lib/datos/queryClient';
import { contarSinLeer } from '@/lib/bandeja';
import { mensajeDeError } from '@/lib/errores';
import { usePerfil } from '@/lib/hooks/usePerfil';
import { useResponsive } from '@/lib/hooks/useResponsive';
import { manualClientes } from '@/lib/manuals/clientes';
import { traerAlFoco } from '@/lib/demoScroll';
import { voz } from '@/lib/negocio/voz';
import { datosDeNuevaClienta } from '@/lib/agenda/buscadorCita';

// La ficha de color la usan tambien la agenda y Mi jornada.
export { FichaColorModal } from '@/components/clientes/FichaColorModal.web';

// La demo guiada pide secciones por nombre.
const SECCION_DEMO: Record<string, string> = { 'cliente-color': 'color', 'cliente-notas': 'notas', 'cliente-historial': 'visitas', ficha: 'resumen', 'cliente-resumen': 'resumen' };
const ETIQUETA_DEMO: Record<string, string> = { color: 'Fórmulas de color y fotos', notas: 'Notas y alergias', visitas: 'Historial de visitas y compras', resumen: 'La ficha de un vistazo' };

/** La mas completa de la cartera: es la que se ensena en el recorrido guiado. */
function escaparate(lista: ClienteCartera[]): ClienteCartera | null {
  const relleno = (c: ClienteCartera) => (c.alergias ? 2 : 0) + (c.etiquetas.length ? 1 : 0) + Math.min(c.visitas, 5) / 5 + (c.gasto_cents ? 1 : 0);
  return lista.reduce<ClienteCartera | null>((mejor, c) => (!mejor || relleno(c) > relleno(mejor) ? c : mejor), null);
}

function Pantalla() {
  const { isMobile } = useResponsive();
  const params = useLocalSearchParams<{ clienteId?: string; filtro?: string; vista?: string }>();
  const perfil = usePerfil();
  const negocioId = perfil?.negocio_id ?? null;
  const qc = useQueryClient();
  const avisar = useTostada();
  const { refreshTrigger } = useCalendarRefresh();

  const cartera = useCartera(negocioId);
  const servicios = useQuery({ queryKey: claves.servicios(negocioId ?? ''), queryFn: () => listarServicios(negocioId as string), enabled: !!negocioId, staleTime: FRESCURA.referencia });
  const profesionales = useQuery({ queryKey: claves.profesionales(negocioId ?? ''), queryFn: () => listarProfesionales(negocioId as string), enabled: !!negocioId, staleTime: FRESCURA.referencia });
  const contactos = useContactos(negocioId);
  const slug = useSlugPortal(negocioId);
  const sinLeer = useQuery({ queryKey: ['conversaciones', negocioId ?? '', 'sinleer'], queryFn: () => contarSinLeer(negocioId as string), enabled: !!negocioId });

  const [seleccionada, setSeleccionada] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroId>('todas');
  const [q, setQ] = useState('');
  const [vistaHoy, setVistaHoy] = useState(false);
  const [nueva, setNueva] = useState(false);
  const [deEntrada, setDeEntrada] = useState<{ nombre: string; telefono: string } | undefined>(undefined);
  const [importar, setImportar] = useState(false);
  const [escribir, setEscribir] = useState<PropuestaEscribir | null>(null);
  const [manual, setManual] = useState(false);
  const [foco, setFoco] = useState<string | null>(null);
  // El foco de la demo busca la seccion cada vez que mira: la ficha se monta despues de pedirlo.
  const focoActual = useRef(foco);
  focoActual.current = foco;
  const objetivoDemo = useMemo(() => ({
    get current() {
      const f = focoActual.current;
      return f ? document.getElementById(f === 'resumen' ? 'ficha-cabecera' : `ficha-${f}`) : null;
    },
  }), []);

  // Una cita hecha en la agenda cambia los numeros de la cartera.
  useEffect(() => { if (negocioId) void qc.invalidateQueries({ queryKey: ['clientes', negocioId, 'cartera'] }); }, [refreshTrigger]); // eslint-disable-line react-hooks/exhaustive-deps

  const hoy = useMemo(() => new Date(), [cartera.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  // Una ficha anonimizada ya no es nadie: sus citas y cobros siguen, pero aqui no hay nada que hacer.
  const clientes = useMemo(() => (cartera.data?.filas ?? []).filter((f) => f.nombre !== 'Cliente anonimizado').map((f) => enriquecer(f, hoy)), [cartera.data, hoy]);
  const conteos = useMemo(() => contarFiltros(clientes), [clientes]);
  const cola = useMemo(() => construirRecordatorios(clientes, hoy, contactos.data ?? []), [clientes, hoy, contactos.data]);
  const totalCola = paraHoy(cola);

  const nombres = useCallback((lista: { id: string; nombre: string }[] | undefined) => (id: string | null) => lista?.find((x) => x.id === id)?.nombre ?? null, []);
  const servicio = useMemo(() => nombres(servicios.data), [nombres, servicios.data]);
  const profesional = useMemo(() => nombres(profesionales.data), [nombres, profesionales.data]);

  // Enlaces desde la agenda, los avisos y el briefing.
  useEffect(() => { if (params.clienteId) setSeleccionada(params.clienteId); }, [params.clienteId]);
  useEffect(() => { const f = filtroDesdeUrl(params.filtro); if (f) setFiltro(f); }, [params.filtro]);
  useEffect(() => { if (params.vista === 'hoy') { setVistaHoy(true); setSeleccionada(null); } }, [params.vista]);

  // Demo guiada.
  useEffect(() => {
    const alEvento = (e: Event) => {
      const accion = (e as CustomEvent).detail?.action;
      if (accion === 'cerrar') { setSeleccionada(null); setFoco(null); return; }
      const seccion = SECCION_DEMO[accion as string];
      if (!seccion) return;
      setSeleccionada((previa) => previa ?? escaparate(clientes)?.id ?? null);
      setFoco(seccion);
    };
    window.addEventListener('mecha-demo', alEvento);
    return () => window.removeEventListener('mecha-demo', alEvento);
  }, [clientes]);

  useEffect(() => { if (foco === 'resumen') traerAlFoco(document.getElementById('ficha-cabecera')); }, [foco, seleccionada]);

  // N nueva clienta. Esc cierra la ficha.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable || e.metaKey || e.ctrlKey) return;
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); setNueva(true); }
      if (e.key === 'Escape') setSeleccionada(null);
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, []);

  const elegir = useCallback((id: string) => { setSeleccionada(id); setVistaHoy(false); setFoco(null); }, []);
  const cliente = clientes.find((c) => c.id === seleccionada) ?? null;
  const migrada = !!cartera.data?.migrada;
  const cargando = !perfil || cartera.isLoading;
  const error = cartera.isError ? mensajeDeError(cartera.error, 'No se ha podido cargar la lista. Recarga la página.') : null;

  const detalle = cliente && negocioId ? (
    <FichaCliente
      key={cliente.id}
      cliente={cliente}
      negocioId={negocioId}
      perfil={perfil}
      servicios={(servicios.data ?? []) as never}
      profesionales={(profesionales.data ?? []) as never}
      cartera={clientes}
      migrada={migrada}
      contactos={contactos.data ?? []}
      onVolver={isMobile ? () => setSeleccionada(null) : undefined}
      onEscribir={setEscribir}
      onAbrir={elegir}
      onBorrada={() => setSeleccionada(null)}
      seccionFoco={foco && foco !== 'resumen' ? foco : null}
    />
  ) : negocioId && !cargando ? (
    <PanelHoy
      cola={cola}
      contactos={contactos.data ?? []}
      cartera={clientes}
      negocioId={negocioId}
      slug={slug.data}
      servicio={servicio}
      profesional={profesional}
      onAbrir={elegir}
      onEscribir={setEscribir}
      onFiltro={(f) => { setFiltro(f); setVistaHoy(false); }}
      onVolver={isMobile ? () => setVistaHoy(false) : undefined}
    />
  ) : null;

  const verDetalle = !isMobile || !!cliente || vistaHoy;
  const verLista = !isMobile || (!cliente && !vistaHoy);

  return (
    <div className="mc mc-pantalla">
      <Estilos />
      {verLista || !isMobile ? (
        <NavClientes
          actual="clientas"
          total={clientes.length}
          sinLeer={sinLeer.data}
          acciones={(
            <>
              {!isMobile ? <Boton tipo="texto" onClick={() => setManual(true)}>Ayuda</Boton> : null}
              {!isMobile ? <Boton tipo="texto" onClick={() => setImportar(true)}>{voz('Traer clientas', 'Traer clientes')}</Boton> : null}
              <Boton tipo={cliente ? 'secundario' : 'primario'} onClick={() => setNueva(true)}>{isMobile ? voz('Nueva', 'Nuevo') : voz('Nueva clienta', 'Nuevo cliente')}</Boton>
              {isMobile ? (
                <Menu etiqueta="Más opciones">
                  {(cerrar) => (
                    <>
                      <button type="button" role="menuitem" onClick={() => { cerrar(); setImportar(true); }}>{voz('Traer clientas', 'Traer clientes')}</button>
                      <button type="button" role="menuitem" onClick={() => { cerrar(); setManual(true); }}>Ayuda</button>
                    </>
                  )}
                </Menu>
              ) : null}
            </>
          )}
        />
      ) : null}

      <div className="mc-dos" style={isMobile && !verLista ? { borderTop: 0 } : undefined}>
        {verLista ? (
          <div className="mc-maestro">
            <ListaClientes
              clientes={clientes}
              conteos={conteos}
              servicio={servicio}
              seleccionada={seleccionada}
              filtro={filtro}
              onFiltro={setFiltro}
              onElegir={elegir}
              q={q}
              onBuscar={setQ}
              cargando={cargando}
              error={error}
              onCrear={(texto) => { setDeEntrada(texto.trim() ? datosDeNuevaClienta(texto) : undefined); setNueva(true); }}
              onTraer={() => setImportar(true)}
              cabeza={isMobile && totalCola > 0 && !q ? (
                <button type="button" className="mc-entrada-hoy" onClick={() => setVistaHoy(true)}>Para hoy <span>{totalCola}</span></button>
              ) : undefined}
            />
          </div>
        ) : null}
        {verDetalle ? <div className="mc-detalle">{detalle}</div> : null}
      </div>

      <DemoSpotlight targetRef={objetivoDemo} active={!!foco} label={foco ? ETIQUETA_DEMO[foco] ?? '' : ''} padding={12} radius={14} />

      {nueva && negocioId ? (
        <ClienteHoja cliente={null} deEntrada={deEntrada} negocioId={negocioId} cartera={clientes} migrada={migrada} onCerrar={() => { setNueva(false); setDeEntrada(undefined); }} onAbrir={(id) => { setNueva(false); elegir(id); }} onGuardada={(id) => { setNueva(false); setDeEntrada(undefined); setQ(''); elegir(id); avisar({ texto: voz('Clienta creada', 'Cliente creado') }); }} />
      ) : null}
      {importar && negocioId ? (
        <ImportarHoja negocioId={negocioId} cartera={clientes} onCerrar={() => setImportar(false)} onHecho={(n) => { setImportar(false); void qc.invalidateQueries({ queryKey: ['clientes', negocioId] }); if (n) avisar({ texto: voz(`${n} clientas importadas`, `${n} clientes importados`) }); }} />
      ) : null}
      {escribir && negocioId ? <EscribirHoja propuesta={escribir} salon={perfil?.nombre_negocio ?? null} negocioId={negocioId} onCerrar={() => setEscribir(null)} /> : null}
      {manual ? <ManualPanel content={manualClientes} isMobile={isMobile} onClose={() => setManual(false)} /> : null}
    </div>
  );
}

function ClientesWeb() {
  return <ProveedorTostadas><Pantalla /></ProveedorTostadas>;
}

export default withClientDataGate(ClientesWeb, 'Clientes');
