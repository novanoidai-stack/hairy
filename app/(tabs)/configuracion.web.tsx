// Ajustes: una portada con buscador, seis grupos y el detalle de cada seccion.
//
// Antes eran 17 pestanas en una lista lateral y 6.600 lineas en este fichero. Cada seccion vive
// ahora en components/config/secciones/ y el mapa de lo que hay en lib/ajustes/registro.ts.
//
// `?tab=` sigue siendo la direccion: los enlaces de Equipo, el onboarding y la demo apuntan a los
// mismos id de siempre. `?ajuste=` lleva ademas a una fila concreta, que es lo que usa el buscador.
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent as KeyboardEventReact } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Btn, SettingsIcon } from '@/components/ui/SettingsAtoms';
import { PageLoader } from '@/components/ui/DesignComponents';
import { DemoSpotlight } from '@/components/ui/DemoSpotlight';
import { traerAlFoco } from '@/lib/demoScroll';
import { canAccessConfig, getUserProfile, type UserProfile } from '@/lib/auth';
import { roleOf } from '@/lib/permissions';
import { supabase, IS_DEMO_MODE } from '@/lib/supabase';
import { reportarError } from '@/lib/reportarError';
import { MiPerfilProfesional } from '@/components/config/MiPerfilProfesional';
import { FilaIr, Mensaje } from '@/components/config/piezas.web';
import { AjustesProvider, useAjustes, type Portal, type Profesional } from '@/components/config/AjustesContexto.web';
import { GRUPOS, destinoDe, grupoDe, seccionDe, seccionesDe, type GrupoId } from '@/lib/ajustes/registro';
import { buscarAjustes, type EntradaExtra, type Resultado } from '@/lib/ajustes/buscar';
import { euros } from '@/lib/ajustes/efectos';
import { resumenHorario, type DiaHorario } from '@/lib/ajustes/horario';
import { TabRecursos } from '@/components/config/TabRecursos.web';
import { TabPresupuestoConceptos } from '@/components/config/TabPresupuestoConceptos';
import { TabMigracionMagica } from '@/components/config/TabMigracionMagica';
import { TabRecompensas } from '@/components/config/TabRecompensas.web';
import { SeccionDatos } from '@/components/config/secciones/Datos.web';
import { SeccionHorario } from '@/components/config/secciones/Horario.web';
import { SeccionServicios } from '@/components/config/secciones/Servicios.web';
import { SeccionAgenda } from '@/components/config/secciones/Agenda.web';
import { SeccionPlantillas } from '@/components/config/secciones/Plantillas.web';
import { SeccionAsistente } from '@/components/config/secciones/Asistente.web';
import { SeccionPortal } from '@/components/config/secciones/Portal.web';
import { SeccionTienda } from '@/components/config/secciones/Tienda.web';
import { SeccionDirectorio } from '@/components/config/secciones/Directorio.web';
import { SeccionSenal } from '@/components/config/secciones/Senal.web';
import { SeccionCobros } from '@/components/config/secciones/Cobros.web';
import { SeccionFiscal } from '@/components/config/secciones/Fiscal.web';
import { SeccionAvisos } from '@/components/config/secciones/Avisos.web';
import { SeccionListaEspera } from '@/components/config/secciones/ListaEspera.web';
import { SeccionResenas } from '@/components/config/secciones/Resenas.web';
import { SeccionAccesos } from '@/components/config/secciones/Accesos.web';
import { SeccionComisiones } from '@/components/config/secciones/Comisiones.web';
import { SeccionJornada } from '@/components/config/secciones/Jornada.web';
import { SeccionCuenta } from '@/components/config/secciones/Cuenta.web';
import { SeccionPlan } from '@/components/config/secciones/Plan.web';
import { SeccionReferidos } from '@/components/config/secciones/Referidos.web';
import { SeccionPrivacidad } from '@/components/config/secciones/Privacidad.web';
import { SeccionAyuda } from '@/components/config/secciones/Ayuda.web';
import { voz } from '@/lib/negocio/voz';
import { usePerfilNegocio } from '@/lib/negocio/usePerfil';
import type { MarcaNegocio } from '@/lib/negocio/enlaces';
import { useMiNegocio } from '@/lib/negocio/miNegocio';
import { nombreRed, REDES, tieneRedes } from '@/lib/negocio/redes';
import { useTieneClub } from '@/lib/club/useClub';
import { local } from '@/lib/negocio/local';

function Recursos() { const { negocioId } = useAjustes(); return <TabRecursos negocioId={negocioId} />; }
function Presupuestos() { const { negocioId } = useAjustes(); return <TabPresupuestoConceptos negocioId={negocioId} />; }
function Importar() { const { negocioId } = useAjustes(); return <TabMigracionMagica negocioId={negocioId} />; }

// Con club de fichas esta seccion no sale en la lista ni en el buscador. A quien llega por un enlace antiguo se
// le dice a donde ir, y lo que ya tuviera creado sigue ahi. Si no se puede saber si tenia algo, se ensena.
function Recompensas() {
  const { negocioId } = useAjustes();
  const router = useRouter();
  const conClub = useTieneClub();
  const { data: deAntes } = useQuery({
    queryKey: ['fidelizacion_antigua', negocioId],
    enabled: conClub && !!negocioId,
    queryFn: async () => {
      const cuentas = await Promise.all(['recompensas', 'niveles_fidelizacion', 'logros'].map((tabla) =>
        supabase.from(tabla).select('id', { count: 'exact', head: true }).eq('negocio_id', negocioId)));
      return cuentas.some((x) => x.error || (x.count ?? 0) > 0);
    },
  });
  if (!conClub) return <TabRecompensas negocioId={negocioId} />;
  return (
    <>
      <Mensaje>De premiar a quien vuelve se encarga ahora el club de fichas.</Mensaje>
      <FilaIr titulo="Abrir el club" sub="Fichas, premios, vales y sobres." onClick={() => router.push('/(tabs)/club' as never)} />
      {deAntes ? (
        <details style={{ marginTop: 24 }}>
          <summary style={{ padding: '12px 0', cursor: 'pointer', color: 'var(--m-tinta-2)' }}>Lo que tenías antes del club</summary>
          <TabRecompensas negocioId={negocioId} />
        </details>
      ) : null}
    </>
  );
}

const CONTENIDO: Record<string, ComponentType> = {
  general: SeccionDatos,
  horarios: SeccionHorario,
  recursos: Recursos,
  servicios: SeccionServicios,
  agenda: SeccionAgenda,
  plantillas: SeccionPlantillas,
  presupuestos: Presupuestos,
  migracion_magica: Importar,
  asistente: SeccionAsistente,
  reserva: SeccionPortal,
  tienda: SeccionTienda,
  directorio: SeccionDirectorio,
  politicas: SeccionSenal,
  pagos: SeccionCobros,
  fiscal: SeccionFiscal,
  notificaciones: SeccionAvisos,
  lista_espera: SeccionListaEspera,
  resenas: SeccionResenas,
  recompensas: Recompensas,
  accesos: SeccionAccesos,
  comisiones: SeccionComisiones,
  jornada: SeccionJornada,
  cuenta: SeccionCuenta,
  plan: SeccionPlan,
  referidos: SeccionReferidos,
  privacidad: SeccionPrivacidad,
  soporte: SeccionAyuda,
};

// El recorrido de la demo habla del plan cuando dice «cuenta».
const ALIAS_DEMO: Record<string, string> = { cuenta: 'plan' };

interface Ruta {
  tab: string | null;
  ajuste: string | null;
}

function rutaDeLaUrl(): Ruta {
  const q = new URLSearchParams(window.location.search);
  return { tab: q.get('tab') ?? (q.get('stripe') ? 'pagos' : null), ajuste: q.get('ajuste') };
}

interface Resumen {
  horario: string | null;
  servicios: number | null;
  catalogo: { id: string; nombre: string; precio: number }[];
  pasarela: 'stripe' | 'redsys' | null;
  nif: boolean;
}

export default function ConfiguracionWeb() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string; ajuste?: string; stripe?: string }>();
  const tabParam = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const ajusteParam = Array.isArray(params.ajuste) ? params.ajuste[0] : params.ajuste;
  // Stripe vuelve de conectar la cuenta sin `tab`: su resultado se ensena en Cobros.
  const tabInicial = tabParam ?? (params.stripe ? 'pagos' : null);
  const [ruta, setRuta] = useState<Ruta>({ tab: tabInicial, ajuste: ajusteParam ?? null });

  // Lo que llega de fuera (el menu, un enlace de Equipo) manda sobre donde estuviera.
  useEffect(() => { setRuta({ tab: tabInicial, ajuste: ajusteParam ?? null }); }, [tabInicial, ajusteParam]);

  // Entre paginas de Ajustes el atras lo llevamos nosotros. Ver `ir`.
  useEffect(() => {
    const alVolver = (e: PopStateEvent) => {
      if (!window.location.pathname.endsWith('/configuracion')) return;
      e.stopImmediatePropagation();
      const r = rutaDeLaUrl();
      setRuta(r);
      router.setParams({ tab: r.tab ?? undefined, ajuste: r.ajuste ?? undefined } as never);
    };
    window.addEventListener('popstate', alVolver, true);
    return () => window.removeEventListener('popstate', alVolver, true);
  }, [router]);

  const [estado, setEstado] = useState<'cargando' | 'profesional' | 'denegado' | 'listo' | 'sin_negocio'>('cargando');
  const [perfil, setPerfil] = useState<UserProfile | null>(null);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [portal, setPortal] = useState<Portal | null>(null);
  const [profesionales, setProfesionales] = useState<Profesional[]>([]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const p = await getUserProfile();
      if (!vivo) return;
      if (!p?.negocio_id) { setEstado('sin_negocio'); return; }
      setPerfil(p);
      if (roleOf(p) === 'profesional') { setEstado('profesional'); return; }
      if (!canAccessConfig(p)) { setEstado('denegado'); return; }
      const [rCfg, rPortal, rProf] = await Promise.all([
        supabase.from('negocio_config').select('config').eq('negocio_id', p.negocio_id).maybeSingle(),
        supabase.from('negocio_portal').select('*').eq('negocio_id', p.negocio_id).maybeSingle(),
        supabase.from('profesionales').select('id, nombre, color, categoria, comision_pct, activo').eq('negocio_id', p.negocio_id).order('nombre'),
      ]);
      if (!vivo) return;
      for (const r of [rCfg, rPortal, rProf]) if (r.error) reportarError(r.error, { origen: 'app', tipo: 'operativo' });
      setConfig((rCfg.data?.config as Record<string, unknown> | null) ?? null);
      setPortal((rPortal.data as Portal | null) ?? null);
      setProfesionales((rProf.data ?? []) as Profesional[]);
      setEstado('listo');
    })();
    return () => { vivo = false; };
  }, []);

  // La entrada del historial no la crea el router a proposito. En un navegador de pestanas, cambiar
  // solo los parametros reemplaza la entrada: el atras del navegador, o deslizar atras en el movil,
  // te sacaba de Ajustes en vez de subir un nivel. Se conserva `history.state` para que el router
  // siga reconociendo la entrada, y al salir de Ajustes el atras vuelve a ser suyo. Pero el router
  // tiene que enterarse de donde estamos: si no, ir a Ajustes desde el menu no haria nada, porque
  // creeria que ya estas en la portada.
  const ir = useCallback((destino: string | null, ajuste?: string) => {
    const q = new URLSearchParams(window.location.search);
    for (const clave of ['tab', 'ajuste', 'stripe']) q.delete(clave);
    if (destino) q.set('tab', destino);
    if (ajuste) q.set('ajuste', ajuste);
    const texto = q.toString();
    window.history.pushState(window.history.state, '', `${window.location.pathname}${texto ? `?${texto}` : ''}`);
    setRuta({ tab: destino, ajuste: ajuste ?? null });
    router.setParams({ tab: destino ?? undefined, ajuste: ajuste ?? undefined, stripe: undefined } as never);
  }, [router]);

  if (estado === 'cargando') return <PageLoader message="" showTip={false} />;
  if (estado === 'profesional' && perfil) return <MiPerfilProfesional userId={perfil.id} />;
  if (estado === 'denegado' || estado === 'sin_negocio' || !perfil) {
    return (
      <div className="aj-marco">
        <main className="aj">
          <h1>Ajustes</h1>
          <Mensaje>{estado === 'denegado' ? local('Solo Propietario y Dirección pueden cambiar los ajustes del salón.') : local('Tu cuenta no tiene un salón asignado.')}</Mensaje>
        </main>
      </div>
    );
  }

  return (
    <AjustesProvider
      perfil={perfil}
      configInicial={config}
      portalInicial={portal}
      profesionalesIniciales={profesionales}
      ir={ir}
      foco={ruta.ajuste}
    >
      <Pantalla tab={ruta.tab} ajuste={ruta.ajuste} />
    </AjustesProvider>
  );
}

function Pantalla({ tab, ajuste }: { tab: string | null; ajuste: string | null }) {
  const { ir, incluye } = useAjustes();
  const destino = destinoDe(tab);
  const marco = useRef<HTMLDivElement>(null);
  const [resumen, setResumen] = useResumen();
  const primeraVez = useRef(true);

  // Cada pagina empieza arriba, salvo que el buscador apunte a una fila. El foco va al titulo: el
  // boton pulsado ya no existe, y sin esto un lector de pantalla se queda sin sitio.
  useEffect(() => {
    if (!ajuste) marco.current?.scrollTo?.({ top: 0 });
    if (primeraVez.current) { primeraVez.current = false; return; }
    if (!ajuste) marco.current?.querySelector<HTMLElement>('.aj h1')?.focus({ preventScroll: true });
  }, [tab, ajuste]);

  // Esc sube un nivel. Los paneles y las confirmaciones se cierran antes: estan por encima.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || destino.tipo === 'portada') return;
      if (document.querySelector('.aj-panel, .aj-dialogo')) return;
      const dentro = (e.target as HTMLElement)?.tagName;
      if (dentro === 'INPUT' || dentro === 'TEXTAREA') return;
      ir(destino.tipo === 'seccion' ? destino.grupo.id : null);
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [destino, ir]);

  // Lleva a la fila buscada y la resalta. Reintenta porque muchas secciones cargan sus datos al abrir.
  useEffect(() => {
    if (!ajuste) return;
    let intentos = 0;
    let quitar: ReturnType<typeof setTimeout> | undefined;
    const reloj = setInterval(() => {
      const fila = marco.current?.querySelector(`[data-ajuste="${ajuste}"]`) as HTMLElement | null;
      if (fila) {
        clearInterval(reloj);
        fila.scrollIntoView({ block: 'center' });
        fila.classList.add('aj-foco');
        quitar = setTimeout(() => fila.classList.remove('aj-foco'), 1800);
      } else if (++intentos > 25) clearInterval(reloj);
    }, 120);
    return () => { clearInterval(reloj); if (quitar) clearTimeout(quitar); };
  }, [ajuste, tab]);

  const spotlight = useDemo(ir, tab, marco);

  useEffect(() => { if (destino.tipo !== 'seccion') setResumen(); }, [destino.tipo, setResumen]);

  const seccion = destino.tipo === 'seccion' ? destino.seccion : null;
  const Contenido = seccion ? CONTENIDO[seccion.id] : null;
  const faltaPlan = seccion?.plan && !incluye(seccion.plan);

  return (
    <div ref={marco} className="aj-marco">
      <main className={`aj${seccion?.id === 'servicios' ? ' ancha' : ''}`}>
        {destino.tipo === 'portada' ? <Portada resumen={resumen} /> : null}
        {destino.tipo === 'grupo' ? <PaginaGrupo grupo={destino.grupo.id} resumen={resumen} /> : null}
        {destino.tipo === 'seccion' && seccion ? (
          <>
            <Atras texto={destino.grupo.titulo} onClick={() => ir(destino.grupo.id)} />
            <h1 tabIndex={-1}>{seccion.titulo}</h1>
            {faltaPlan ? (
              <>
                <Mensaje>Esto va con el plan Estudio.</Mensaje>
                <Btn variant="primary" onClick={() => ir('plan')}>Ver los planes</Btn>
              </>
            ) : Contenido ? <Contenido /> : null}
          </>
        ) : null}
      </main>
      {spotlight}
    </div>
  );
}

function Atras({ texto, onClick }: { texto: string; onClick: () => void }) {
  return (
    <button type="button" className="aj-atras" onClick={onClick}>
      <SettingsIcon name="chevronBack" size={18} />
      {texto}
    </button>
  );
}

function useResumen(): [Resumen | null, () => void] {
  const { negocioId } = useAjustes();
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const cargar = useCallback(() => {
    void (async () => {
      const [rHor, rSrv, rPas, rFis] = await Promise.all([
        supabase.from('negocio_horarios').select('dia_semana, abierto, apertura, cierre, pausa_inicio, pausa_fin').eq('negocio_id', negocioId),
        supabase.from('servicios').select('id, nombre, precio').eq('negocio_id', negocioId).eq('activo', true).order('nombre'),
        supabase.from('negocio_pasarela').select('configurado, proveedor, stripe_account_id').eq('negocio_id', negocioId).maybeSingle(),
        supabase.from('config_fiscal').select('nif').eq('negocio_id', negocioId).maybeSingle(),
      ]);
      for (const r of [rHor, rSrv, rPas, rFis]) if (r.error) reportarError(r.error, { origen: 'app', tipo: 'operativo' });
      const dias: Record<number, DiaHorario> = {};
      (rHor.data ?? []).forEach((d: any) => {
        dias[d.dia_semana] = {
          abierto: d.abierto, apertura: d.apertura ?? '', cierre: d.cierre ?? '',
          pausa_inicio: d.pausa_inicio ?? '', pausa_fin: d.pausa_fin ?? '',
        };
      });
      const pasarela = rPas.data as { configurado?: boolean; proveedor?: string; stripe_account_id?: string } | null;
      setResumen({
        horario: rHor.data?.length ? resumenHorario(dias) : null,
        servicios: rSrv.data?.length ?? null,
        catalogo: (rSrv.data ?? []) as Resumen['catalogo'],
        pasarela: pasarela?.proveedor === 'redsys' ? 'redsys' : (pasarela?.stripe_account_id || pasarela?.configurado) ? 'stripe' : null,
        nif: Boolean((rFis.data as { nif?: string } | null)?.nif),
      });
    })();
  }, [negocioId]);
  return [resumen, cargar];
}

function lineaDeGrupo(id: GrupoId, r: Resumen | null, c: ReturnType<typeof useAjustes>): string {
  const nombre = c.portal?.nombre_publico || c.cfg.nombre || c.perfil.nombre_negocio || '';
  switch (id) {
    case 'salon': return `${[nombre, r?.horario].filter(Boolean).join('. ') || 'Datos, horario y puestos'}.`;
    case 'agenda_servicios':
      return r?.servicios != null ? `${r.servicios} ${r.servicios === 1 ? 'servicio' : 'servicios'} en el catálogo.` : 'Catálogo y reglas de la agenda.';
    case 'reservas_pagos': {
      const portal = c.portal?.portal_activo ? 'Portal activo' : 'Portal apagado';
      const cobros = r?.pasarela === 'stripe' ? 'cobros con Stripe' : r?.pasarela === 'redsys' ? 'cobros con tu banco' : 'sin cobros online';
      return `${portal}, ${cobros}.`;
    }
    case 'mensajes':
      return c.cfg.notifRecordatorioActiva ? `Recordatorio ${c.cfg.notifRecordatorioHoras} h antes.` : 'Recordatorios apagados.';
    case 'equipo_accesos': {
      const n = c.profesionales.filter((p) => p.activo !== false).length;
      return `${n} ${n === 1 ? 'persona' : 'personas'} en la agenda.`;
    }
    case 'tu_cuenta': return c.perfil.email;
  }
}

function Portada({ resumen }: { resumen: Resumen | null }) {
  const c = useAjustes();
  const [consulta, setConsulta] = useState('');
  const [activo, setActivo] = useState(0);
  // Lo que hay en este salon tambien se busca: «precio del balayage», «comisión de Laura».
  const marca = useMiNegocio(c.negocioId);
  const conRedes = tieneRedes(marca, c.portal?.redes);
  const extras = useMemo<EntradaExtra[]>(() => [
    ...(conRedes ? [{ id: 'redes', seccion: 'reserva', titulo: 'Tus redes', ayuda: 'Salen en la portada de tu web.', sinonimos: [...REDES.map(nombreRed), 'redes sociales'] }] : []),
    ...(resumen?.catalogo ?? []).map((s) => ({
      id: `servicio:${s.id}`, seccion: 'servicios', titulo: s.nombre, ayuda: euros(Number(s.precio) || 0),
      sinonimos: ['precio', 'duracion', 'tiempo', 'servicio', 'cuanto cuesta'],
    })),
    ...c.profesionales.map((p) => ({
      id: `persona:${p.id}`, seccion: 'comisiones', titulo: p.nombre,
      ayuda: `Comisión ${p.comision_pct ?? c.cfg.comisionBase} %`, sinonimos: ['comision', 'porcentaje'],
    })),
  ], [resumen, conRedes, c.profesionales, c.cfg.comisionBase]);
  const conClub = useTieneClub();
  const resultados = useMemo(() => buscarAjustes(consulta, 8, extras), [consulta, extras, conClub]);
  const entrada = useRef<HTMLInputElement>(null);
  const buscando = consulta.trim().length > 0;

  useEffect(() => { setActivo(0); }, [consulta]);

  useEffect(() => {
    const atajo = (e: KeyboardEvent) => {
      const dentro = (e.target as HTMLElement)?.tagName;
      if (e.key === '/' && dentro !== 'INPUT' && dentro !== 'TEXTAREA') { e.preventDefault(); entrada.current?.focus(); }
    };
    window.addEventListener('keydown', atajo);
    return () => window.removeEventListener('keydown', atajo);
  }, []);

  const abrir = (r: Resultado) => c.ir(r.seccion, r.tipo === 'seccion' ? undefined : r.id);

  const alTeclear = (e: KeyboardEventReact<HTMLInputElement>) => {
    if (e.key === 'Escape') setConsulta('');
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActivo((i) => Math.min(i + 1, resultados.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActivo((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && resultados[activo]) abrir(resultados[activo]);
  };

  return (
    <>
      <h1 tabIndex={-1}>Ajustes</h1>
      <label className="aj-buscador">
        <SettingsIcon name="search" size={18} />
        <input
          ref={entrada}
          type="search"
          value={consulta}
          placeholder="Busca un ajuste o di lo que quieres"
          aria-label="Buscar en Ajustes"
          onChange={(e) => setConsulta(e.target.value)}
          onKeyDown={alTeclear}
        />
      </label>

      {buscando ? (
        resultados.length ? (
          <div>
            {resultados.map((r, i) => {
              const seccion = seccionDe(r.seccion);
              const grupo = grupoDe(r.grupo);
              const donde = r.tipo === 'seccion' ? grupo?.titulo : `${grupo?.titulo} › ${seccion?.titulo}`;
              return (
                <div key={`${r.tipo}-${r.id}`} className={i === activo ? 'aj-activa' : undefined}>
                  <FilaIr titulo={r.titulo} sub={r.ayuda ? `${r.ayuda} ${donde}.` : donde} onClick={() => abrir(r)} />
                </div>
              );
            })}
          </div>
        ) : (
          <>
            <Mensaje>No encuentro «{consulta.trim()}». Prueba con otras palabras o escríbenos.</Mensaje>
            <FilaIr titulo="Escribir a Mecha" onClick={() => c.ir('soporte', 'mensaje_soporte')} />
          </>
        )
      ) : (
        <div>
          {GRUPOS.map((g) => (
            <FilaIr key={g.id} grande titulo={g.titulo} sub={lineaDeGrupo(g.id, resumen, c)} onClick={() => c.ir(g.id)} />
          ))}
        </div>
      )}
    </>
  );
}

// El valor de la derecha en cada fila: lo que pasa ahora, sin tener que entrar.
function valorDeSeccion(id: string, c: ReturnType<typeof useAjustes>, r: Resumen | null, marca: MarcaNegocio | null): { texto?: string; aviso?: boolean } {
  const seccion = seccionDe(id);
  if (seccion?.plan && !c.incluye(seccion.plan)) return { texto: 'Plan Estudio' };
  switch (id) {
    case 'horarios': return { texto: r?.horario?.split(',')[0] };
    case 'servicios': return { texto: r?.servicios != null ? String(r.servicios) : undefined };
    case 'pagos':
      if (!r) return {};
      return r.pasarela ? { texto: r.pasarela === 'stripe' ? 'Stripe' : 'Tu banco' } : { texto: 'Sin conectar', aviso: true };
    case 'fiscal': return r && !r.nif ? { texto: 'Falta el NIF', aviso: true } : {};
    case 'reserva': return { texto: c.portal?.portal_activo ? 'Activo' : 'Apagado' };
    case 'tienda': return { texto: marca?.paginas.tienda ? 'Abierta' : undefined };
    case 'directorio': return { texto: c.portal?.directorio_visible ? 'Listado' : 'No listado' };
    case 'politicas': return { texto: c.cfg.depositoDinamicoActivo ? voz('Según la clienta', 'Según el cliente') : 'Por servicio' };
    case 'lista_espera': return { texto: c.cfg.listaEsperaMatchingActivo ? 'Sola' : 'A mano' };
    case 'asistente': return c.incluye('ia_chispa') ? { texto: c.cfg.asistenteAgendaActivo ? 'Activo' : 'Apagado' } : {};
    case 'comisiones': return { texto: `${c.cfg.comisionBase} %` };
    default: return {};
  }
}

function PaginaGrupo({ grupo, resumen }: { grupo: GrupoId; resumen: Resumen | null }) {
  const c = useAjustes();
  usePerfilNegocio();
  const marca = useMiNegocio(c.negocioId);
  useTieneClub();
  const titulo = grupoDe(grupo)?.titulo ?? '';
  return (
    <>
      <Atras texto="Ajustes" onClick={() => c.ir(null)} />
      <h1 tabIndex={-1}>{titulo}</h1>
      <div>
        {seccionesDe(grupo).map((s) => {
          const v = valorDeSeccion(s.id, c, resumen, marca);
          return <FilaIr key={s.id} titulo={s.titulo} sub={s.que} valor={v.texto} aviso={v.aviso} onClick={() => c.ir(s.id)} />;
        })}
      </div>
    </>
  );
}

// El recorrido guiado de la demo: abre la seccion que nombra la voz y enfoca un trozo corto. Vigila
// de forma continua porque la seccion se repinta al cargar y el nodo enfocado se queda huerfano.
function useDemo(ir: (tab: string | null) => void, tab: string | null, marco: { current: HTMLDivElement | null }) {
  const [accion, setAccion] = useState<string | null>(null);
  const objetivo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const alEvento = (e: Event) => {
      const a = (e as CustomEvent).detail?.action as string | undefined;
      if (a?.startsWith('config-')) {
        const id = a.replace('config-', '');
        ir(ALIAS_DEMO[id] ?? id);
        setAccion(a);
      } else if (a === 'cerrar') setAccion(null);
    };
    window.addEventListener('mecha-demo', alEvento);
    return () => window.removeEventListener('mecha-demo', alEvento);
  }, [ir]);

  useEffect(() => {
    if (accion === null) { objetivo.current = null; return; }
    let raf = 0;
    let ultimo = 0;
    const elegir = () => {
      const raiz = marco.current;
      const t = (raiz?.querySelector('[data-demo-config]') || raiz?.querySelector('section > header') || raiz?.querySelector('h1')) as HTMLElement | null;
      if (t && t.getBoundingClientRect().height > 0) {
        if (objetivo.current !== t) traerAlFoco(t);
        objetivo.current = t;
      }
    };
    const vigilar = (ms: number) => {
      raf = requestAnimationFrame(vigilar);
      if (ms - ultimo < 150) return;
      ultimo = ms;
      const actual = objetivo.current;
      if (actual?.isConnected && actual.getBoundingClientRect().height > 0) return;
      elegir();
    };
    elegir();
    raf = requestAnimationFrame(vigilar);
    return () => cancelAnimationFrame(raf);
  }, [accion, tab, marco]);

  return IS_DEMO_MODE ? <DemoSpotlight targetRef={objetivo} active={accion !== null} padding={10} radius={16} /> : null;
}
