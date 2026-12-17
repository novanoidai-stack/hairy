import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, useColorScheme } from 'react-native';
import { aplicarTema, CLAVE_TEMA, esModoTema, esOscuro, guardarTema, leerTema, TEMA_DEFECTO, type ThemeMode } from './tema';

interface ThemeCtx {
  mode: ThemeMode;
  isDark: boolean;
  setMode: (m: ThemeMode) => void;
}

const WEB = Platform.OS === 'web';

const Ctx = createContext<ThemeCtx>({ mode: TEMA_DEFECTO, isDark: false, setMode: () => {} });

const consultaOscuro = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const nativo = useColorScheme();
  // En web se escucha directamente: Automatico tiene que cambiar en vivo, al anochecer, sin recargar.
  const [sistemaWeb, setSistemaWeb] = useState(() => (consultaOscuro()?.matches ? 'dark' : 'light'));
  const system = WEB ? sistemaWeb : nativo;
  // En web la lectura es sincrona: la app monta ya con su tema, sin un primer render en claro.
  const [mode, setModeState] = useState<ThemeMode>(WEB ? leerTema : TEMA_DEFECTO);
  const [ready, setReady] = useState(WEB);

  useEffect(() => {
    if (WEB) return;
    AsyncStorage.getItem('@hairy:theme')
      .then(v => { if (esModoTema(v)) setModeState(v); })
      .finally(() => setReady(true));
  }, []);

  const isDark = esOscuro(mode, system);

  useEffect(() => {
    if (WEB) aplicarTema(isDark);
  }, [isDark]);

  useEffect(() => {
    const consulta = WEB ? consultaOscuro() : null;
    if (!consulta) return undefined;
    const alCambiar = () => setSistemaWeb(consulta.matches ? 'dark' : 'light');
    consulta.addEventListener('change', alCambiar);
    return () => consulta.removeEventListener('change', alCambiar);
  }, []);

  // Otra pestana de la misma app ha cambiado el tema.
  useEffect(() => {
    if (!WEB || typeof window === 'undefined') return undefined;
    const alCambiar = (e: StorageEvent) => { if (e.key === CLAVE_TEMA) setModeState(leerTema()); };
    window.addEventListener('storage', alCambiar);
    return () => window.removeEventListener('storage', alCambiar);
  }, []);

  function setMode(m: ThemeMode) {
    setModeState(m);
    if (WEB) guardarTema(m);
    else AsyncStorage.setItem('@hairy:theme', m).catch(() => {});
  }

  if (!ready) return null;

  return <Ctx.Provider value={{ mode, isDark, setMode }}>{children}</Ctx.Provider>;
}

export function useThemeMode() {
  return useContext(Ctx);
}
