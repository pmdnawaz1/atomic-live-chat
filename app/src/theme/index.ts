import { useColorScheme, type ColorSchemeName } from 'react-native';
import { useSettingsStore, type Appearance } from '../store/settingsStore';

/**
 * ChatGPT-style neutral palette: monochrome surfaces, a single near-white /
 * near-black "primary" for the send button and selected states, and blue
 * reserved for links and the active web-search chip.
 */
export interface Theme {
  scheme: 'light' | 'dark';
  bg: string;
  /** Sheets, menus, popovers. */
  bgElevated: string;
  /** Sidebar / drawer surface. */
  bgSidebar: string;
  /** Composer, search fields, inputs. */
  bgInput: string;
  /** Pressed / selected row background. */
  bgPressed: string;
  bgBubbleUser: string;
  bgBubbleAssistant: string;
  bgCode: string;
  border: string;
  text: string;
  textMuted: string;
  textFaint: string;
  /** Foreground on top of `accent` (e.g. the send arrow). */
  textOnAccent: string;
  /** Primary action color — white in dark mode, black in light mode. */
  accent: string;
  accentMuted: string;
  link: string;
  /** Active web-search chip. */
  highlight: string;
  highlightBg: string;
  danger: string;
  overlay: string;
}

const light: Theme = {
  scheme: 'light',
  bg: '#ffffff',
  bgElevated: '#ffffff',
  bgSidebar: '#f9f9f9',
  bgInput: '#f4f4f4',
  bgPressed: '#ececec',
  bgBubbleUser: '#f4f4f4',
  bgBubbleAssistant: 'transparent',
  bgCode: '#171717',
  border: '#e5e5e5',
  text: '#0d0d0d',
  textMuted: '#5d5d5d',
  textFaint: '#8f8f8f',
  textOnAccent: '#ffffff',
  accent: '#0d0d0d',
  accentMuted: '#ececec',
  link: '#2964aa',
  highlight: '#0285ff',
  highlightBg: 'rgba(2,133,255,0.10)',
  danger: '#e02e2a',
  overlay: 'rgba(0,0,0,0.35)',
};

const dark: Theme = {
  scheme: 'dark',
  bg: '#212121',
  bgElevated: '#2f2f2f',
  bgSidebar: '#171717',
  bgInput: '#303030',
  bgPressed: '#2a2a2a',
  bgBubbleUser: '#303030',
  bgBubbleAssistant: 'transparent',
  bgCode: '#0d0d0d',
  border: '#3a3a3a',
  text: '#ececec',
  textMuted: '#b4b4b4',
  textFaint: '#8f8f8f',
  textOnAccent: '#0d0d0d',
  accent: '#ffffff',
  accentMuted: '#3a3a3a',
  link: '#7ab7ff',
  highlight: '#48aaff',
  highlightBg: 'rgba(72,170,255,0.16)',
  danger: '#f87171',
  overlay: 'rgba(0,0,0,0.55)',
};

/**
 * Resolves the effective color scheme: an explicit appearance pick wins, and
 * 'system' follows the phone (defaulting to light when unknown).
 */
export function resolveScheme(
  appearance: Appearance,
  systemScheme: ColorSchemeName | null | undefined
): 'light' | 'dark' {
  if (appearance === 'light' || appearance === 'dark') return appearance;
  return systemScheme === 'dark' ? 'dark' : 'light';
}

export function useTheme(): Theme {
  const systemScheme = useColorScheme();
  const appearance = useSettingsStore((s) => s.appearance);
  return resolveScheme(appearance, systemScheme) === 'dark' ? dark : light;
}
