import { useColorScheme } from 'react-native';

export interface Theme {
  scheme: 'light' | 'dark';
  bg: string;
  bgElevated: string;
  bgInput: string;
  bgBubbleUser: string;
  bgBubbleAssistant: string;
  bgCode: string;
  border: string;
  text: string;
  textMuted: string;
  textOnAccent: string;
  accent: string;
  accentMuted: string;
  danger: string;
  overlay: string;
}

const light: Theme = {
  scheme: 'light',
  bg: '#ffffff',
  bgElevated: '#f7f7f8',
  bgInput: '#f0f0f0',
  bgBubbleUser: '#2563eb',
  bgBubbleAssistant: '#f0f0f0',
  bgCode: '#1f2937',
  border: '#e5e5e5',
  text: '#111111',
  textMuted: '#6b6b6b',
  textOnAccent: '#ffffff',
  accent: '#2563eb',
  accentMuted: '#dbeafe',
  danger: '#dc2626',
  overlay: 'rgba(0,0,0,0.4)',
};

const dark: Theme = {
  scheme: 'dark',
  bg: '#131316',
  bgElevated: '#1e1e22',
  bgInput: '#26262b',
  bgBubbleUser: '#2563eb',
  bgBubbleAssistant: '#26262b',
  bgCode: '#0d0d0f',
  border: '#2e2e33',
  text: '#f2f2f3',
  textMuted: '#9a9aa2',
  textOnAccent: '#ffffff',
  accent: '#3b82f6',
  accentMuted: '#1e3a5f',
  danger: '#f87171',
  overlay: 'rgba(0,0,0,0.6)',
};

export function useTheme(): Theme {
  const scheme = useColorScheme();
  return scheme === 'dark' ? dark : light;
}

export const themes = { light, dark };
