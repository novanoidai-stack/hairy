// La barra de arriba. Cuatro destinos con su icono y su palabra, los mismos que en el movil: antes
// eran catorce iconos de colores en un rail que habia que aprenderse. Lo demas vive dentro de cada destino o en el menu de la
// persona. Ver docs/fase-b/LENGUAJE.md.
import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { MechaMark } from '@/components/ui/MechaMark';
import { useMarca } from '@/lib/negocio/usePerfil';
import { AvisosSheet } from '@/components/avisos/AvisosSheet';
import { useAvisos } from '@/lib/hooks/useAvisos';
import { getUserProfile, can, roleLabel, signOut, type UserProfile, type Capability } from '@/lib/auth';
import { identidadActiva, soltarIdentidad, suscribirIdentidad, type IdentidadActiva } from '@/lib/identidadActiva';
import { useThemeMode } from '@/lib/themeContext';
import { OPCIONES_TEMA } from '@/lib/tema';
import { local } from '@/lib/negocio/local';

type Destino = { label: string; icono: string; href: string; cap?: Capability; rutas: string[] };

const DESTINOS: Destino[] = [
  { label: 'Agenda', icono: 'calendar', href: '/(tabs)', rutas: ['/', '/citas', '/lista-espera'] },
  { label: 'Clientes', icono: 'people', href: '/(tabs)/clientes', cap: 'clientes.ver', rutas: ['/clientes', '/bandeja'] },
  { label: 'Caja', icono: 'wallet', href: '/(tabs)/caja', cap: 'config.ver', rutas: ['/caja', '/presupuestos'] },
  {
    label: local('Salón'),
    icono: 'storefront',
    href: '/(tabs)/salon',
    rutas: ['/salon', '/informes', '/equipo', '/mi-jornada', '/inventario', '/campanas', '/resenas', '/red', '/club'],
  },
];

// El logo del salon si ha pedido su marca en el programa; si no, la llama de Mecha.
// Y si el logo no carga (lo borraron, no hay red), tambien la llama: la barra no se queda sin nada.
function MarcaDeLaBarra() {
  const logo = useMarca()?.logo ?? null;
  const [roto, setRoto] = useState<string | null>(null);
  if (!logo || roto === logo) return <MechaMark size={20} />;
  return <img className="m-barra-logo" src={logo} alt="" onError={() => setRoto(logo)} />;
}

export function BarraGlobal() {
  const router = useRouter();
  const pathname = usePathname();
  const [profile, setProfile] = useState<UserProfile | null | undefined>(undefined);
  const [identidad, setIdentidad] = useState<IdentidadActiva | null>(identidadActiva());
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [avisosAbiertos, setAvisosAbiertos] = useState(false);
  const avisos = useAvisos();
  const { mode, setMode } = useThemeMode();
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getUserProfile().then(setProfile).catch(() => setProfile(null));
  }, []);

  // Al cambiar de persona en un dispositivo compartido cambia el rol, y con el, el menu.
  useEffect(() => suscribirIdentidad((i) => {
    setIdentidad(i);
    getUserProfile().then(setProfile).catch(() => {});
  }), []);

  useEffect(() => {
    if (!menuAbierto) return;
    const fuera = (e: MouseEvent) => {
      if (menu.current && !menu.current.contains(e.target as Node)) setMenuAbierto(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuAbierto(false); };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', esc);
    };
  }, [menuAbierto]);

  // Mientras carga se ensena todo, para que el menu no baile al entrar.
  const permitido = (cap?: Capability) => !cap || !profile || can(profile, cap);
  const nombre = identidad?.nombre || [profile?.nombre, profile?.apellido].filter(Boolean).join(' ').trim();
  const iniciales = nombre ? nombre.split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 2) : '';
  const detalle = [(profile?.nombre_negocio || '').trim(), profile ? roleLabel(profile) : ''].filter(Boolean).join(' · ');

  const ir = (href: string) => {
    setMenuAbierto(false);
    router.replace(href as any);
  };

  const salirALaWeb = () => {
    try { (window.top || window).location.href = '/'; } catch { window.location.href = '/'; }
  };

  const cerrarSesion = async () => {
    await signOut();
    salirALaWeb();
  };

  return (
    <header className="m-barra">
      <nav className="m-barra-dentro" aria-label="Principal">
        <button type="button" className="m-barra-marca" onClick={() => ir('/(tabs)')} aria-label="Ir a la agenda">
          <MarcaDeLaBarra />
        </button>

        {DESTINOS.filter((d) => permitido(d.cap)).map((d) => {
          const activo = d.rutas.includes(pathname);
          return (
            <button
              key={d.label}
              type="button"
              className={`m-barra-enlace${activo ? ' activo' : ''}`}
              aria-current={activo ? 'page' : undefined}
              onClick={() => ir(d.href)}
            >
              <Ionicons name={(activo ? d.icono : `${d.icono}-outline`) as never} size={18} color="currentColor" />
              {d.label}
            </button>
          );
        })}

        <div className="m-barra-hueco" />

        <button
          type="button"
          className="m-barra-busca"
          data-coach="chispa-bubble"
          aria-haspopup="dialog"
          onClick={() => window.dispatchEvent(new CustomEvent('mecha-chispa-open'))}
        >
          <Ionicons name="search-outline" size={15} color="var(--m-pista)" />
          <span>Busca o pide algo</span>
          <kbd>{/Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl K'}</kbd>
        </button>

        <button
          type="button"
          className="m-barra-icono"
          aria-label={avisos.total > 0 ? `Avisos: ${avisos.total}` : 'Avisos'}
          title="Avisos"
          aria-haspopup="dialog"
          aria-expanded={avisosAbiertos}
          onClick={() => { avisos.refresh(); setAvisosAbiertos(true); }}
        >
          <Ionicons name="notifications-outline" size={19} color="var(--m-tinta)" />
          {avisos.total > 0 ? <span className="m-barra-cuenta">{avisos.total > 9 ? '9+' : avisos.total}</span> : null}
        </button>

        <div className="m-barra-persona" ref={menu}>
          <button
            type="button"
            className="m-barra-avatar"
            aria-label="Tu cuenta"
            aria-expanded={menuAbierto}
            onClick={() => setMenuAbierto((v) => !v)}
          >
            {iniciales || <Ionicons name="person-outline" size={14} color="var(--m-sobre-tinta)" />}
          </button>

          {menuAbierto ? (
            <div className="m-menu" role="menu">
              <div className="m-menu-cabeza">
                <div className="m-menu-nombre">{nombre || 'Mi cuenta'}</div>
                {detalle ? <div className="m-menu-detalle">{detalle}</div> : null}
              </div>
              {/* Dentro del menu y sin cerrarlo: el cambio se ve al momento y se puede seguir probando. */}
              <div className="m-menu-tema" role="group" aria-label="Aspecto">
                {OPCIONES_TEMA.map((o) => (
                  <button key={o.value} type="button" role="menuitemradio" aria-checked={mode === o.value} onClick={() => setMode(o.value)}>
                    {o.label}
                  </button>
                ))}
              </div>
              <hr />
              <button type="button" role="menuitem" onClick={() => ir('/(tabs)/configuracion')}>Ajustes</button>
              <button type="button" role="menuitem" onClick={() => ir('/(tabs)/ayuda')}>Ayuda</button>
              {identidad ? (
                <button type="button" role="menuitem" onClick={() => { setMenuAbierto(false); soltarIdentidad(); }}>
                  Cambiar de persona
                </button>
              ) : null}
              <hr />
              <button type="button" role="menuitem" onClick={salirALaWeb}>Volver a la web</button>
              <button type="button" role="menuitem" onClick={cerrarSesion}>Cerrar sesión</button>
            </div>
          ) : null}
        </div>
      </nav>

      <AvisosSheet visible={avisosAbiertos} onClose={() => setAvisosAbiertos(false)} avisos={avisos} />
    </header>
  );
}
