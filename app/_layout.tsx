import { useEffect, useState } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { supabase, IS_DEMO_MODE, signInDemoViewer, AUTH_STORAGE_KEY } from '@/lib/supabase';
import { getUserProfile } from '@/lib/auth';
import { View, ActivityIndicator, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WebScrollbarStyles } from '@/components/WebScrollbarStyles';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { MotionStyles } from '@/lib/motion';
import { QueryClientProvider } from '@tanstack/react-query';
import { crearQueryClient } from '@/lib/datos/queryClient';
import { ThemeProvider } from '@/lib/themeContext';
import { CalendarProvider } from '@/lib/calendarContext';
import { PrivacyConsentProvider } from '@/lib/privacyConsentContext';
import { PrivacyConsentModal } from '@/components/PrivacyConsentModal';
import { GuardaIdentidad } from '@/components/acceso/GuardaIdentidad';
import { GuardaSuscripcion } from '@/components/acceso/GuardaSuscripcion';
import { instalarCazadorDeErrores } from '@/lib/reportarError';
import { aplicarTamanoTexto, leerTamanoTexto, esTamanoTexto, normalizarTamanoTexto, sincronizarTamanoTexto, EVENTO_TAMANO_TEXTO } from '@/lib/tamanoTexto';
import { ChispaLauncher } from '@/components/chispa/ChispaLauncher';
import { GlobalErrorBoundary } from '@/components/GlobalErrorBoundary';
import { DemoZonaGlobal } from '@/components/ui/DemoZonaGlobal';
import { AyudaPantalla } from '@/components/ayuda/AyudaPantalla';
import { GuardaInicio } from '@/components/inicio/GuardaInicio';
import { ListaInicio } from '@/components/inicio/ListaInicio';
import { esRutaVistaPrevia } from '@/lib/inicio/vistaPrevia';
import { useTheme } from '@/lib/theme';
import { DESIGN_TOKENS } from '@/lib/designTokens';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from '@expo-google-fonts/inter';
import * as SplashScreen from 'expo-splash-screen';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import './globals.css';
import { reconciliarPerfil } from '@/lib/negocio/perfil';
import { reconciliarMarcaConCuenta } from '@/lib/negocio/cuenta';

// Una sola cache para toda la app, creada al cargar el modulo y no dentro del
// render: si se creara en el cuerpo de RootLayout, cada re-render fabricaria un
// cliente nuevo y la cache se perderia entera en cada vuelta, que es justo lo
// contrario de lo que se busca.
const queryClient = crearQueryClient();

// Inject default text color + PWA bits.
// Las fuentes NO se piden aqui: la hoja de Google Fonts (Inter + Bricolage +
// Instrument Serif) va ya en el <head> de web/app/index.html, que la inyecta
// scripts/postbuild-web.mjs. Antes se pedia ademas desde aqui y desde
// WebScrollbarStyles, asi que el navegador descargaba la MISMA hoja tres veces.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  // PWA: manifest. No se puede usar app/+html.tsx (este proyecto exporta en modo
  // SPA, no static; +html.tsx no se aplica), asi que se inyecta en runtime igual
  // que las fuentes de arriba. El theme-color ya viene en index.html y lo mueve el
  // tema (lib/tema.ts).
  const manifestLink = document.createElement('link');
  manifestLink.rel = 'manifest';
  manifestLink.href = '/app/manifest.json';
  document.head.appendChild(manifestLink);

  // Inject global CSS with warm charcoal as default text on light bg.
  // (Aqui habia un @font-face de Ionicons apuntando a un CDN. Sobraba: la fuente
  // viaja en el propio bundle y se sirve desde /app/assets, asi que en produccion
  // la CSP bloqueaba esa peticion y solo dejaba un error en consola.)
  const style = document.createElement('style');
  style.textContent = `
    * { color: var(--m-tinta); }
    input::placeholder, textarea::placeholder { color: var(--m-pista) !important; }
    input, select, textarea { background-color: var(--m-fondo); color: var(--m-tinta) !important; border-color: var(--m-linea-2); }
    option { background-color: var(--m-panel); color: var(--m-tinta) !important; }
  `;
  document.head.appendChild(style);
}

if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync();
}

function ThemedRoot({ children, isPublicRoute, enInicio }: { children: React.ReactNode; isPublicRoute?: boolean; enInicio?: boolean }) {
  const { c, isDark } = useTheme();
  // Inicio es a pantalla completa: la barra de prueba, Chispa y el aviso de privacidad
  // no pueden pisar una pregunta. El aviso se acepta dentro, en la primera pantalla.
  const conApp = !isPublicRoute && !enInicio;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.bg }}>
      <WebScrollbarStyles />
      <MotionStyles />
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <OfflineBanner />
      {conApp && <PrivacyConsentModal />}
      {/* Salon con un solo correo: antes de nada, quien eres (solo en panel interno, nunca en reservas publicas del marketplace). */}
      {!isPublicRoute && <GuardaIdentidad />}
      {/* Estado de suscripcion: aviso de dias restantes en prueba y bloqueo al caducar */}
      {conApp && <GuardaSuscripcion />}
      {conApp && <ChispaLauncher />}
      {/* Quien tiene que pasar por la puesta en marcha, y lo que le falta despues. */}
      {conApp && <GuardaInicio />}
      {conApp && <ListaInicio />}
      {conApp && <AyudaPantalla />}
      {children}
    </GestureHandlerRootView>
  );
}

const webModal = Platform.OS === 'web'
  ? { presentation: 'transparentModal' as const, headerShown: false }
  : {};

// --- Quien puede estar dentro de /app -------------------------------------
// 'completo'    -> equipo Mecha o cuenta de pago: adelante.
// 'free'        -> cuenta gratis: su sitio es /acceso.html.
// 'desconocido' -> no hemos podido leer perfil ni saber si es staff.

type Veredicto = 'completo' | 'free' | 'desconocido';

// La respuesta de is_staff hay que distinguirla de un fallo: `false` por error
// de red no es lo mismo que "no es del equipo" (a un staff lo echariamos).
async function esStaffCierto(): Promise<boolean | null> {
  const { data, error } = await supabase.rpc('is_staff');
  if (error) return null;
  return data === true;
}

// Una lectura fallida no decide nada, asi que se reintenta con esperas cortas
// antes de rendirse (un parpadeo de red no debe cambiar quien entra).
async function veredictoDeAcceso(cancelado: () => boolean): Promise<Veredicto> {
  const esperas = [0, 700, 1800];
  for (const espera of esperas) {
    if (espera) await new Promise((r) => setTimeout(r, espera));
    if (cancelado()) return 'desconocido';
    const [profile, staff] = await Promise.all([getUserProfile(), esStaffCierto()]);
    if (cancelado()) return 'desconocido';
    if (staff === true) return 'completo';
    if (!profile || staff === null) continue; // lectura incompleta: otra vuelta
    return String(profile.plan || '').toLowerCase() === 'free' ? 'free' : 'completo';
  }
  return 'desconocido';
}

// --- Sesion: "no hay" no es lo mismo que "no he podido leerla" -------------
// getSession() devuelve null tambien cuando el token habia caducado y el
// refresco fallo (por ejemplo un parpadeo de red): el refresh_token puede
// seguir siendo perfectamente bueno. Echar a la calle en ese caso es el viejo
// "te logueas y se te sale afuera" que ya se corrigio en veredictoDeAcceso().
// Si NO hay nada guardado, en cambio, no hay nada que reintentar: fuera y ya.
function haySesionGuardada(): boolean {
  try {
    return !!window.localStorage.getItem(AUTH_STORAGE_KEY);
  } catch {
    return false; // modo privado: sin almacen no hay sesion que recuperar
  }
}

// Tope de la recuperacion. Con la red caida del todo, auth-js reintenta el
// refresco por dentro con esperas largas, y sin este tope el visitante se
// quedaba medio minuto mirando el spinner. Pasado el tope se le manda a la
// landing, que es lo que hacia antes.
const LIMITE_RECUPERACION_MS = 8000;

async function reintentarSesion(cancelado: () => boolean): Promise<any | null> {
  const intentos = async (): Promise<any | null> => {
    for (const espera of [500, 1500]) {
      await new Promise((r) => setTimeout(r, espera));
      if (cancelado()) return null;
      const { data } = await supabase.auth.getSession();
      if (data?.session) return data.session;
      // Si por el camino ha desaparecido lo guardado (signOut, sesion
      // revocada), ya no es un fallo de lectura: es que no hay sesion.
      if (!haySesionGuardada()) return null;
    }
    return null;
  };
  const rendirse = new Promise<null>((r) => setTimeout(() => r(null), LIMITE_RECUPERACION_MS));
  return Promise.race([intentos(), rendirse]);
}

const CLAVE_ACCESO = 'mecha_acceso:';

function recordarAcceso(uid: string, valor: 'free' | 'completo') {
  if (!uid) return;
  try { window.localStorage.setItem(CLAVE_ACCESO + uid, valor); } catch { /* modo privado */ }
}

function recuerdoDeAcceso(uid: string): string | null {
  if (!uid) return null;
  try { return window.localStorage.getItem(CLAVE_ACCESO + uid); } catch { return null; }
}

export default function RootLayout() {
  // Los .ttf de Inter solo hacen falta en NATIVO. En web la fuente llega como
  // woff2 desde Google Fonts (ver el <head> de index.html), asi que cargar
  // ademas los cinco ttf del bundle eran 1,7 MB de descarga para nada.
  const [fontsLoaded, fontError] = useFonts(
    Platform.OS === 'web'
      ? {}
      : {
          Inter_400Regular,
          Inter_500Medium,
          Inter_600SemiBold,
          Inter_700Bold,
          Inter_800ExtraBold,
        },
  );

  const [session, setSession] = useState<any>(undefined);
  // Demo compartida: hasta que no aterriza su sesion no se puede consultar nada.
  // Si dejamos montar las pantallas antes, lanzan sus consultas sin token, se
  // quedan vacias y NO se reintentan: el visitante veia "0 citas" para siempre.
  // Esto marca cuando ya no tiene sentido seguir esperando (fallo o timeout).
  const [demoSinSesion, setDemoSinSesion] = useState(false);
  // Hay sesion guardada pero getSession no la ha podido resolver todavia: se
  // reintenta manteniendo el spinner (ver reintentarSesion).
  const [recuperandoSesion, setRecuperandoSesion] = useState(false);
  const router = useRouter();
  const segments = useSegments();
  const isWeb = Platform.OS === 'web';
  // Portal de reserva publica (app/r/[slug]), valoraciones (app/resena/[slug]) y gestion
  // de cita (app/cita/[id]): son anonimos, sin sesion. Quedan exentos de los guards de auth
  // (web y nativo) para que el cliente final pueda reservar / gestionar su cita.
  const isPublicRoute = ['r', 'resena', 'cita', 'pago', 'pagar', 'presupuesto', 'contacto'].includes(String(segments[0]));
  const enInicio = String(segments[0]) === 'inicio';
  // Solo en localhost y solo con ?vista=: recorrer Inicio con datos simulados, sin sesion.
  const vistaPreviaInicio = isWeb && esRutaVistaPrevia();

  useEffect(() => {
    if (fontError) {
      console.error('Font loading error:', fontError);
    }
  }, [fontError]);

  useEffect(() => {
    if (!isWeb && fontsLoaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, isWeb]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setSession(session));
    return () => subscription.unsubscribe();
  }, []);

  // Errores que no pasan por ningun try/catch ni por el boundary de React
  // (promesas sin capturar, scripts sueltos). Sin esto se perdian del todo.
  useEffect(() => instalarCazadorDeErrores(), []);

  // Modo "Texto grande" (ajuste por cuenta en negocio_config.tamanoTexto).
  // Se aplica con el cache local ANTES de nada (sin flash de tamano normal) y
  // luego se reconcilia con lo guardado en la cuenta en cuanto hay sesion:
  // si el salon lo activo en otro dispositivo, aqui tambien se agranda.
  // Solo en el software (las rutas publicas —reserva, valoraciones— son para
  // clientes finales y mantienen su tamano).
  useEffect(() => {
    if (!isWeb || typeof window === 'undefined' || isPublicRoute) return;
    aplicarTamanoTexto(leerTamanoTexto());
    const alCambiar = () => aplicarTamanoTexto(leerTamanoTexto());
    window.addEventListener('storage', alCambiar);
    window.addEventListener(EVENTO_TAMANO_TEXTO, alCambiar as EventListener);
    if (!session) return;
    let cancelado = false;
    (async () => {
      const profile = await getUserProfile();
      if (cancelado || !profile?.negocio_id) return;
      const { data, error } = await supabase
        .from('negocio_config')
        .select('config')
        .eq('negocio_id', profile.negocio_id)
        .maybeSingle();
      if (cancelado) return;
      // El perfil del negocio (barberia, clientes, que se ensena) sale de la misma fila. Si cambia
      // el vocabulario hay que recargar: cientos de textos se leyeron al cargar la pagina. Con un
      // fallo de lectura no se toca nada: la red no puede convertir una barberia en peluqueria.
      if (!error && reconciliarPerfil((data?.config ?? {}) as Record<string, unknown>) === 'voz') {
        window.location.reload();
        return;
      }
      if (!error) void reconciliarMarcaConCuenta((data?.config ?? {}) as Record<string, unknown>, profile.negocio_id);
      const v = (data?.config as Record<string, unknown> | null)?.tamanoTexto;
      // Sin clave guardada (nunca configurado): manda lo que ya habia aqui.
      if (esTamanoTexto(v)) sincronizarTamanoTexto(normalizarTamanoTexto(v));
    })();
    return () => {
      cancelado = true;
      window.removeEventListener('storage', alCambiar);
      window.removeEventListener(EVENTO_TAMANO_TEXTO, alCambiar as EventListener);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWeb, isPublicRoute, session]);

  // Salvavidas de la espera de demo: si la peticion se queda colgada del todo,
  // dejamos pasar igualmente en vez de dejar al visitante mirando un spinner
  // eterno. Es el ultimo recurso: el caso normal de fallo lo resuelve antes
  // signInDemoViewer(), que reintenta y avisa en cuanto se rinde.
  useEffect(() => {
    if (!IS_DEMO_MODE || session) return;
    const t = setTimeout(() => setDemoSinSesion(true), 10000);
    return () => clearTimeout(t);
  }, [session]);

  useEffect(() => {
    if (session === undefined) return;
    // WEB: el UNICO acceso es el login de la landing (acceso.html), mismo origen
    // que /app — tanto en Vercel como en el espejo local. No hay login interno en
    // web: si no hay sesion, siempre se vuelve a la landing para entrar por
    // "Entrar al software". (El login interno solo existe en nativo, ver abajo.)
    if (Platform.OS === 'web') {
      if (!session && !isPublicRoute && !vistaPreviaInicio && typeof window !== 'undefined') {
        // Modo demo (iframe de demo.html): sesion aislada con la cuenta demo
        // compartida. Asi TODOS los visitantes ven la misma demo, sin tocar la
        // sesion personal del sitio. Si el login de demo falla, no redirigimos
        // (el marco de demo.html ya muestra su propio aviso).
        if (IS_DEMO_MODE) {
          // signInDemoViewer ya reintenta por dentro; si vuelve con error (o
          // peta), es que no hay nada que hacer y se monta la demo sin sesion.
          signInDemoViewer()
            .then((r) => { if (r?.error) setDemoSinSesion(true); })
            .catch(() => setDemoSinSesion(true));
          return;
        }
        // Nada guardado: no hay sesion de verdad, a la landing sin dar vueltas.
        if (!haySesionGuardada()) {
          window.location.href = '/acceso.html';
          return;
        }
        // Hay sesion guardada pero no hemos podido resolverla. Se reintenta
        // antes de echar a nadie; mientras tanto seguimos en el spinner en vez
        // de montar la app sin token (pantallas vacias que no se reintentan).
        let cancelado = false;
        setRecuperandoSesion(true);
        reintentarSesion(() => cancelado)
          .catch(() => null)
          .then((s) => {
            if (cancelado) return;
            setRecuperandoSesion(false);
            if (s) setSession(s);
            else window.location.href = '/acceso.html';
          });
        // Si la sesion aparece por otro lado (onAuthStateChange) se corta el
        // reintento y se quita el spinner: si no, se quedaria girando.
        return () => { cancelado = true; setRecuperandoSesion(false); };
      }
      return;
    }
    // NATIVO (iOS/Android): no hay landing web, asi que el login interno
    // (app/login.tsx) es el acceso de la app.
    const inAuthGroup = segments[0] === 'login';
    if (!session && !inAuthGroup && !isPublicRoute) {
      router.replace('/login');
    } else if (session && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [session, segments]);

  // El software es solo para el equipo (staff) y las cuentas full.
  // Una cuenta free que abre /app directamente (ventana principal, no el iframe
  // de la demo) se manda a /acceso.html, su pantalla. Dentro de la demo (iframe)
  // si puede mirar: alli el limite son sus visitas, no el plan.
  // Las rutas publicas (portal de reserva /r/ y valoraciones /resena/) quedan
  // exentas: son para el cliente final, da igual que sesion tenga el navegador.
  useEffect(() => {
    if (!isWeb || !session || typeof window === 'undefined' || isPublicRoute) return;
    const embedded = window.top !== window.self;
    const inApp = window.location.pathname.startsWith('/app');
    if (embedded || !inApp) return;
    let cancel = false;
    (async () => {
      const uid = String(session?.user?.id || '');
      const veredicto = await veredictoDeAcceso(() => cancel);
      if (cancel) return;
      // Sabemos que es free -> a su pantalla, y lo apuntamos.
      if (veredicto === 'free') {
        recordarAcceso(uid, 'free');
        window.location.href = '/acceso.html';
        return;
      }
      if (veredicto === 'completo') {
        recordarAcceso(uid, 'completo');
        return;
      }
      // No hemos podido saberlo ni reintentando. Aqui antes se dejaba pasar
      // siempre (fail-open): un fallo de red bastaba para colar a una cuenta
      // free en el software. Ahora tiramos de lo ultimo que SI supimos de esta
      // misma cuenta: si era free, fuera; si nunca lo supimos o tenia acceso,
      // la dejamos seguir — que es lo que evita el viejo bug de "te logueas y
      // se te sale afuera" cuando la lectura del perfil falla un instante.
      if (recuerdoDeAcceso(uid) === 'free') {
        window.location.href = '/acceso.html';
      }
    })();
    return () => { cancel = true; };
  }, [session, isWeb, isPublicRoute]);

  // Puente de navegacion para la vista previa (demo.html embebe /app en un iframe).
  // Cada paso de la guia manda { type:'mecha-nav', route } y aqui movemos la app.
  // Ademas { type:'mecha-demo', action } abre paneles reales (nueva cita, ficha,
  // notificaciones): lo reemitimos como CustomEvent para que cada pantalla escuche
  // sin acoplarse al puente. Solo aceptamos mensajes del mismo origen.
  useEffect(() => {
    if (!isWeb || typeof window === 'undefined') return;
    // La pantalla destino puede tardar en montarse (pantallas grandes como
    // Configuracion, o datos por red). Si la accion llega antes de que exista su
    // escucha, se pierde y el paso se queda sin foco. Por eso la repetimos un
    // par de veces: todas las acciones de la demo son idempotentes.
    const reenvios: ReturnType<typeof setTimeout>[] = [];
    let ultima = '';
    const emitir = (accion: string) => {
      window.dispatchEvent(new CustomEvent('mecha-demo', { detail: { action: accion } }));
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const data = e.data as { type?: string; route?: string; action?: string } | null;
      if (!data) return;
      if (data.type === 'mecha-nav' && typeof data.route === 'string') {
        router.push(data.route as never);
      } else if (data.type === 'mecha-demo' && typeof data.action === 'string') {
        const accion = data.action;
        ultima = accion;
        while (reenvios.length) clearTimeout(reenvios.pop()!);
        emitir(accion);
        if (accion !== 'cerrar') {
          [900, 2000, 3400].forEach((ms) => {
            reenvios.push(setTimeout(() => { if (ultima === accion) emitir(accion); }, ms));
          });
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      while (reenvios.length) clearTimeout(reenvios.pop()!);
    };
  }, [isWeb]);

  if (!isWeb && !fontsLoaded) {
    return null;
  }

  // Espera de la sesion de demo (con salvavidas de 8s por si el login falla o
  // se queda colgado: mejor entrar y que la pantalla avise que quedarse fijo).
  const esperandoDemo = isWeb && IS_DEMO_MODE && session === null && !isPublicRoute && !demoSinSesion;

  if (session === undefined || esperandoDemo || recuperandoSesion) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: DESIGN_TOKENS.bg }}>
        <ActivityIndicator size="large" color={DESIGN_TOKENS.primary} />
      </View>
    );
  }

  return (
    <GlobalErrorBoundary>
    <QueryClientProvider client={queryClient}>
    <PrivacyConsentProvider>
    <CalendarProvider>
    <ThemeProvider>
    <SafeAreaProvider>
    <ThemedRoot isPublicRoute={isPublicRoute} enInicio={enInicio}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="login" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="inicio" />
        <Stack.Screen name="r/[slug]" />
        <Stack.Screen name="resena/[slug]" />
        <Stack.Screen name="screens/agenda-detalle" options={{ ...webModal, headerShown: Platform.OS !== 'web', title: 'Cita', headerStyle: { backgroundColor: DESIGN_TOKENS.bg }, headerTintColor: DESIGN_TOKENS.text }} />
        <Stack.Screen name="screens/nueva-cita" options={{ ...webModal, headerShown: Platform.OS !== 'web', title: 'Nueva cita', headerBackTitle: 'Agenda', headerStyle: { backgroundColor: DESIGN_TOKENS.bg }, headerTintColor: DESIGN_TOKENS.text }} />
        <Stack.Screen name="screens/configuracion" options={{ headerShown: true, title: 'Configuración', headerStyle: { backgroundColor: DESIGN_TOKENS.bg }, headerTintColor: DESIGN_TOKENS.text }} />
      </Stack>
      {/* Foco guiado generico de la demo: enfoca cualquier `data-demo` de cualquier pantalla. */}
      {isWeb && IS_DEMO_MODE && <DemoZonaGlobal />}
      {isWeb && <Analytics />}
      {isWeb && <SpeedInsights />}
    </ThemedRoot>
    </SafeAreaProvider>
    </ThemeProvider>
    </CalendarProvider>
    </PrivacyConsentProvider>
    </QueryClientProvider>
    </GlobalErrorBoundary>
  );
}
