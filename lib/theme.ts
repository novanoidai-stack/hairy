import { Platform } from 'react-native';
import { useThemeMode } from './themeContext';

export const colors = {
  // Fuego Mecha
  primary: '#D83A00',
  primaryLight: '#ff8a3d',
  primaryDark: '#B53000',
  primarySoft: '#fdece6',

  success: '#1E7F4F',
  successSoft: '#dff5ec',
  warning: '#B25000',
  warningSoft: '#fdeccd',
  danger: '#D70015',
  dangerSoft: '#fbe2e0',

  light: {
    bg: '#FFFFFF',
    bgSecondary: '#FFFFFF',
    bgTertiary: '#F5F5F7',
    surface: '#ffffff',
    surfaceHover: '#F5F5F7',
    border: 'rgba(0,0,0,0.08)',
    borderStrong: 'rgba(0,0,0,0.14)',
    text: '#1D1D1F',
    textSecondary: '#6E6E73',
    textTertiary: '#6E6E73',
    tabBar: '#FFFFFF',
    tabBarBorder: 'rgba(0,0,0,0.08)',
  },
  // La tabla de docs/fase-b/LENGUAJE.md. En nativo es lo unico que cambia con el tema: las pantallas
  // que usan DESIGN_TOKENS siguen en claro, y por eso el selector completo solo esta en web.
  dark: {
    bg: '#000000',
    bgPanel: '#161617',
    bgCard: '#161617',
    bgCardHi: '#2c2c2e',
    bgSecondary: '#161617',
    bgTertiary: '#2c2c2e',
    surface: '#161617',
    surfaceHover: '#2c2c2e',
    border: 'rgba(255,255,255,0.14)',
    borderStrong: 'rgba(255,255,255,0.22)',
    text: '#F5F5F7',
    textSecondary: '#86868B',
    textTertiary: '#6E6E73',
    textMuted: '#48484a',
    tabBar: '#161617',
    tabBarBorder: 'rgba(255,255,255,0.14)',
  },
  // En web una sola tabla sirve para los dos temas: son variables y las cambia app/globals.css.
  web: {
    bg: 'var(--m-fondo)',
    bgSecondary: 'var(--m-fondo)',
    bgTertiary: 'var(--m-superficie)',
    surface: 'var(--m-tarjeta)',
    surfaceHover: 'var(--m-tarjeta-hi)',
    border: 'var(--m-linea)',
    borderStrong: 'var(--m-linea-2)',
    text: 'var(--m-tinta)',
    textSecondary: 'var(--m-tinta-2)',
    textTertiary: 'var(--m-tinta-2)',
    tabBar: 'var(--m-panel)',
    tabBarBorder: 'var(--m-linea)',
  },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
};

export const fontSize = {
  xs: 11,
  sm: 13,
  md: 15,
  lg: 17,
  xl: 20,
  xxl: 24,
  xxxl: 30,
};

export const fontWeight = {
  regular: '400' as const,
  medium: '500' as const,
  semibold: '600' as const,
  bold: '700' as const,
  extrabold: '800' as const,
};

export const shadow = {
  sm: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  md: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
};

export function useTheme() {
  const { isDark } = useThemeMode();
  const c = Platform.OS === 'web' ? colors.web : isDark ? colors.dark : colors.light;
  return { isDark, c, colors, spacing, radius, fontSize, fontWeight, shadow };
}
