import { View, TouchableOpacity, StyleSheet, Modal, Pressable, ScrollView, Platform } from 'react-native';
import { TText } from '@/components/ui/TText';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { DESIGN_TOKENS } from '@/lib/designTokens';
import { AvisosSheet } from '@/components/avisos/AvisosSheet';
import { useAvisos } from '@/lib/hooks/useAvisos';
import { getUserProfile, can, roleOf, roleLabel, type UserProfile, type Capability } from '@/lib/auth';
import { IS_DEMO_MODE } from '@/lib/supabase';
import { incluyePlan, type FuncionPlan } from '@/lib/planes';
import { useAppLang } from '@/lib/hooks/useAppLang';
import { useThemeMode } from '@/lib/themeContext';
import { OPCIONES_TEMA } from '@/lib/tema';
import { local } from '@/lib/negocio/local';
import { cerrarSesion, volverALaWeb } from '@/lib/negocio/salida';
import { identidadActiva, soltarIdentidad, suscribirIdentidad } from '@/lib/identidadActiva';

const tokens = DESIGN_TOKENS;

type NavItem = {
  name: string;        // nombre de la ruta en el Tabs navigator (= nombre de archivo)
  label: string;       // label resuelto en runtime via i18n
  labelKey: string;    // clave i18n
  icon: string;        // Ionicons (se le anade "-outline" cuando esta inactivo)
  route: string;       // ruta expo-router para router.navigate
  cap?: Capability;    // capacidad requerida (gating por rol)
  managerOnly?: boolean;
  plan?: FuncionPlan;   // funcion del plan que hace falta (gating por plan contratado)
  agrupa?: string[];
};

// Los cuatro destinos de la app, igual que en la barra de escritorio. `agrupa`: las pantallas que
// viven dentro de ese destino, para que siga marcado al entrar en ellas.
const PRIMARY: NavItem[] = [
  { name: 'index', label: 'Agenda', labelKey: 'nav_hoy', icon: 'calendar', route: '/(tabs)', agrupa: ['citas', 'lista-espera'] },
  { name: 'clientes', label: 'Clientes', labelKey: 'nav_clientes', icon: 'people', route: '/(tabs)/clientes', cap: 'clientes.ver', agrupa: ['bandeja'] },
  { name: 'caja', label: 'Caja', labelKey: 'nav_caja', icon: 'wallet', route: '/(tabs)/caja', managerOnly: true, agrupa: ['presupuestos'] },
  { name: 'salon', label: local('Salón'), labelKey: 'nav_salon', icon: 'storefront', route: '/(tabs)/salon', agrupa: ['informes', 'equipo', 'mi-jornada', 'inventario', 'campanas', 'resenas'] },
];

// La hoja "Mas": lo que en escritorio vive en el menu de la persona.
const MORE: NavItem[] = [
  { name: 'configuracion', label: 'Ajustes', labelKey: 'nav_configuracion', icon: 'settings', route: '/(tabs)/configuracion' },
  { name: 'ayuda', label: 'Ayuda', labelKey: 'nav_ayuda', icon: 'help-buoy', route: '/(tabs)/ayuda' },
];

// Padding inferior respetando la zona segura del notch en web; valor fijo en nativo.
const SAFE_BOTTOM = Platform.OS === 'web'
  ? ('calc(8px + env(safe-area-inset-bottom, 0px))' as any)
  : 8;

type TabBarProps = {
  // Props del custom tabBar de react-navigation (las tipamos en laxo para no
  // depender del paquete @react-navigation directamente).
  state?: any;
  navigation?: any;
};

export function MobileTabBar({ state }: TabBarProps) {
  const router = useRouter();
  const { t } = useAppLang();
  const [profile, setProfile] = useState<UserProfile | null | undefined>(undefined);
  const [moreOpen, setMoreOpen] = useState(false);
  // Avisos globales: accesibles desde cualquier pagina via la hoja "Mas".
  const [avisosOpen, setAvisosOpen] = useState(false);
  const avisos = useAvisos();
  const { mode, setMode } = useThemeMode();

  // Gating por rol (mismo criterio que el Sidebar de escritorio). Defensivo:
  // mientras carga (undefined) o sin sesion (null) se muestra todo.
  useEffect(() => {
    getUserProfile().then(setProfile).catch(() => setProfile(null));
  }, []);
  // Al cambiar de persona en un dispositivo compartido cambia el rol, y con el, lo que se ensena.
  const [identidad, setIdentidad] = useState(identidadActiva());
  useEffect(() => suscribirIdentidad((i) => {
    setIdentidad(i);
    getUserProfile().then(setProfile).catch(() => {});
  }), []);
  const allows = (item: NavItem) => {
    // Plan contratado: mismo criterio que el Sidebar. La demo lo ensena todo.
    if (item.plan && !IS_DEMO_MODE && profile && !incluyePlan(profile, item.plan)) return false;
    if (item.managerOnly) {
      return profile === undefined || profile === null
        || profile.role === 'owner' || profile.role === 'admin';
    }
    if (item.name === 'configuracion' && roleOf(profile) === 'profesional') return true;
    return !item.cap || profile === undefined || profile === null || can(profile, item.cap);
  };

  const primaryItems = PRIMARY.filter(allows);
  const moreItems = MORE.filter(allows);

  const currentName: string = state?.routes?.[state.index]?.name ?? 'index';
  const moreNames = new Set(MORE.map((m) => m.name));
  const moreActive = moreNames.has(currentName);

  // Navegamos por el router de expo-router (router.push), el mismo camino que ya
  // usan el Sidebar de escritorio y el puente del tour (mecha-nav). No usamos el
  // navigation.navigate del navegador react-navigation porque actualiza ruta y
  // pestana activa pero deja la escena anterior pintada encima. Evitamos
  // re-navegar si ya estamos en la ruta.
  const go = (item: NavItem) => {
    // Ajustes es la excepcion: dentro de una seccion, tocarlo vuelve a la portada.
    if (currentName === item.name && item.name !== 'configuracion') return;
    router.replace(item.route as any);
  };

  const fullName = identidad?.nombre || [profile?.nombre, profile?.apellido].filter(Boolean).join(' ').trim();
  const accountName = fullName || profile?.email || 'Mi cuenta';
  const salonName = (profile?.nombre_negocio || '').trim();
  const roleText = profile ? roleLabel(profile) : '';
  const accountSubtitle = [salonName, roleText].filter(Boolean).join(' · ');
  const accountInitials = fullName
    ? fullName.split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 2)
    : (profile?.email ? profile.email.charAt(0).toUpperCase() : 'M');

  // Lo mismo que hay al final del menu de la persona en escritorio.
  const salidas = [
    { icono: 'people-outline', texto: 'Cambiar de persona', hay: !!identidad, ir: () => { void soltarIdentidad(); } },
    { icono: 'arrow-back-outline', texto: 'Volver a la web', hay: Platform.OS === 'web', ir: () => volverALaWeb(profile?.negocio_id) },
    { icono: 'log-out-outline', texto: 'Cerrar sesión', hay: true, ir: () => { void cerrarSesion(profile?.negocio_id); } },
  ].filter((x) => x.hay);

  const renderTab = (item: NavItem) => {
    const active = currentName === item.name || !!item.agrupa?.includes(currentName);
    const color = active ? tokens.text : tokens.textTertiary;
    return (
      <TouchableOpacity
        key={item.name}
        style={s.tab}
        onPress={() => go(item)}
        activeOpacity={0.7}
        {...({ accessibilityRole: 'button', accessibilityLabel: t(item.labelKey) || item.label, dataSet: { coach: `nav-${item.name === 'index' ? 'agenda' : item.name}` } } as any)}
      >
        <Ionicons name={(active ? item.icon : `${item.icon}-outline`) as any} size={23} color={color} />
        <TText style={[s.tabLabel, { color }]} numberOfLines={1}>{t(item.labelKey) || item.label}</TText>
      </TouchableOpacity>
    );
  };

  return (
    <>
      <View style={s.bar}>
        {primaryItems.map(renderTab)}
        {/* "Busca o pide algo": lo que en escritorio esta en la barra de arriba. Aqui va en la de abajo
            y no flotando: un boton encima del contenido chocaria con el de "Nueva cita" de la agenda.
            Solo en web, que es donde vive la ventana. */}
        {Platform.OS === 'web' && (
          <TouchableOpacity
            style={s.tab}
            onPress={() => window.dispatchEvent(new CustomEvent('mecha-chispa-open'))}
            activeOpacity={0.7}
            {...({ accessibilityRole: 'button', accessibilityLabel: 'Busca o pide algo', dataSet: { coach: 'chispa-bubble' } } as any)}
          >
            <Ionicons name="search-outline" size={23} color={tokens.textTertiary} />
            <TText style={[s.tabLabel, { color: tokens.textTertiary }]} numberOfLines={1}>Buscar</TText>
          </TouchableOpacity>
        )}
        {/* Boton "Mas": abre la hoja con el resto de secciones. Lleva
            data-coach="nav-mas" porque el recorrido guiado lo enfoca cuando la
            pantalla que presenta no tiene pestana propia en movil. */}
        <TouchableOpacity
          style={s.tab}
          onPress={() => setMoreOpen(true)}
          activeOpacity={0.7}
          {...({ accessibilityRole: 'button', accessibilityLabel: 'Más opciones', dataSet: { coach: 'nav-mas' } } as any)}
        >
          <View>
            <Ionicons
              name={(moreActive || moreOpen ? 'menu' : 'menu-outline') as any}
              size={23}
              color={moreActive || moreOpen ? tokens.text : tokens.textTertiary}
            />
            {avisos.total > 0 && (
              <View style={{ position: 'absolute', top: -1, right: -3, width: 7, height: 7, borderRadius: 999, backgroundColor: tokens.primary }} />
            )}
          </View>
          <TText style={[s.tabLabel, { color: moreActive || moreOpen ? tokens.text : tokens.textTertiary }]} numberOfLines={1}>
            {t('nav_mas')}
          </TText>
        </TouchableOpacity>
      </View>

      <Modal visible={moreOpen} transparent animationType="slide" onRequestClose={() => setMoreOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setMoreOpen(false)} />
        <View style={s.sheet}>
          <View style={s.grabber} />

          {/* Cuenta */}
          <TouchableOpacity
            style={s.accountRow}
            onPress={() => { setMoreOpen(false); router.push('/(tabs)/configuracion?tab=cuenta'); }}
            activeOpacity={0.7}
            {...({ accessibilityRole: 'button', accessibilityLabel: 'Configuración de mi cuenta' } as any)}
          >
            <View style={s.accountAvatar}>
              <TText style={s.accountInitial}>{accountInitials || ''}</TText>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <TText style={s.accountName} numberOfLines={1}>{accountName}</TText>
              {accountSubtitle ? <TText style={s.accountRole} numberOfLines={1}>{accountSubtitle}</TText> : null}
            </View>
          </TouchableOpacity>

          {/* Avisos globales con badge; abre la hoja de avisos con navegacion a resolver */}
          <TouchableOpacity
            style={s.row}
            onPress={() => { setMoreOpen(false); avisos.refresh(); setAvisosOpen(true); }}
            activeOpacity={0.7}
            {...({ accessibilityRole: 'button', accessibilityLabel: 'Avisos' } as any)}
          >
            <View style={s.rowIcon}>
              <Ionicons name="notifications-outline" size={20} color={tokens.textSecondary} />
            </View>
            <TText style={s.rowLabel} numberOfLines={1}>Avisos</TText>
            {avisos.total > 0 && (
              <View style={{ borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: tokens.primary }}>
                <TText style={{ fontSize: 12, fontWeight: '700', color: tokens.onPrimary }}>{avisos.total}</TText>
              </View>
            )}
            <Ionicons name="chevron-forward" size={18} color={tokens.textTertiary} />
          </TouchableOpacity>

          {/* Lo que en escritorio esta en el menu de la persona. Solo en web: en nativo el tema aun no
              llega a todas las pantallas. */}
          {Platform.OS === 'web' && (
            <View style={s.temaFila} {...({ role: 'radiogroup', 'aria-label': 'Aspecto' } as any)}>
              {OPCIONES_TEMA.map((o) => {
                const activo = mode === o.value;
                return (
                  <TouchableOpacity
                    key={o.value}
                    style={[s.temaOpcion, activo && s.temaOpcionActiva]}
                    onPress={() => setMode(o.value)}
                    activeOpacity={0.7}
                    {...({ role: 'radio', 'aria-checked': activo } as any)}
                  >
                    <TText style={[s.temaTexto, activo && s.temaTextoActivo]} numberOfLines={1}>{o.label}</TText>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
            {moreItems.map((item) => {
              const active = currentName === item.name;
              return (
                <TouchableOpacity
                  key={item.name}
                  style={[s.row, active && s.rowActive]}
                  onPress={() => { setMoreOpen(false); go(item); }}
                  activeOpacity={0.7}
                >
                  <View style={[s.rowIcon, active && s.rowIconActive]}>
                    <Ionicons
                      name={(active ? item.icon : `${item.icon}-outline`) as any}
                      size={20}
                      color={active ? tokens.primary : tokens.textSecondary}
                    />
                  </View>
                  <TText style={[s.rowLabel, active && s.rowLabelActive]} numberOfLines={1}>{t(item.labelKey) || item.label}</TText>
                  <Ionicons name="chevron-forward" size={18} color={tokens.textTertiary} />
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {!IS_DEMO_MODE && (
            <View style={s.salidas}>
              {salidas.map((x) => (
                <TouchableOpacity
                  key={x.texto}
                  style={s.exitRow}
                  onPress={() => { setMoreOpen(false); x.ir(); }}
                  activeOpacity={0.7}
                  {...({ accessibilityRole: 'button', accessibilityLabel: x.texto } as any)}
                >
                  <Ionicons name={x.icono as any} size={18} color={tokens.textSecondary} />
                  <TText style={s.exitLabel}>{x.texto}</TText>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
      </Modal>

      <AvisosSheet visible={avisosOpen} onClose={() => setAvisosOpen(false)} avisos={avisos} />
    </>
  );
}

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: tokens.bgPanel,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tokens.borderHi,
    paddingTop: 7,
    paddingBottom: SAFE_BOTTOM,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 2,
    minHeight: 44,
  },
  tabLabel: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: '600',
    letterSpacing: 0.1,
    marginTop: 1,
    width: '100%',
    textAlign: 'center',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: tokens.overlayHi,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: tokens.bgPanel,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: 10,
    paddingBottom: (Platform.OS === 'web'
      ? ('calc(18px + env(safe-area-inset-bottom, 0px))' as any)
      : 18),
    borderTopWidth: 1,
    borderTopColor: tokens.borderHi,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 -16px 50px rgba(0,0,0,0.22)' as any }
      : { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: -8 } }),
  },
  grabber: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 999,
    backgroundColor: tokens.borderHiHi,
    marginBottom: 14,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
    paddingHorizontal: 2,
    marginBottom: tokens.spacing.sm,
  },
  accountAvatar: {
    width: 38,
    height: 38,
    borderRadius: 999,
    backgroundColor: tokens.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  accountInitial: {
    color: tokens.onPrimary,
    fontWeight: '700',
    fontSize: 14,
  },
  accountName: {
    fontSize: tokens.fontSize.base,
    fontWeight: '700',
    color: tokens.text,
  },
  accountRole: {
    fontSize: tokens.fontSize.xs,
    color: tokens.textTertiary,
    marginTop: 2,
  },
  temaFila: {
    flexDirection: 'row',
    gap: 1,
    padding: 2,
    marginTop: tokens.spacing.sm,
    borderRadius: 12,
    backgroundColor: tokens.bgCardHi,
  },
  temaOpcion: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  temaOpcionActiva: {
    backgroundColor: tokens.bgElevated,
  },
  temaTexto: {
    fontSize: 14,
    fontWeight: '500',
    color: tokens.text,
  },
  temaTextoActivo: {
    fontWeight: '600',
    color: tokens.text,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: tokens.radius.lg,
  },
  rowActive: {
    backgroundColor: tokens.primarySoft,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: tokens.radius.lg,
    backgroundColor: tokens.bgCardHi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconActive: {
    backgroundColor: tokens.primarySoft,
  },
  rowLabel: {
    flex: 1,
    fontSize: tokens.fontSize.base,
    fontWeight: '600',
    color: tokens.text,
  },
  rowLabelActive: {
    color: tokens.primaryHi,
    fontWeight: '700',
  },
  salidas: {
    marginTop: tokens.spacing.md,
    paddingTop: tokens.spacing.xs,
    borderTopWidth: 1,
    borderTopColor: tokens.border,
  },
  exitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    minHeight: 44,
    paddingHorizontal: 2,
  },
  exitLabel: {
    fontSize: tokens.fontSize.base,
    fontWeight: '500',
    color: tokens.textSecondary,
  },
} as any);
