import type { LinkingOptions } from '@react-navigation/native';
import type { RootStackParamList } from './RootNavigator';

/**
 * Deep links (`personalsmartai://`, see app.json `scheme`). In particular a
 * share link can be opened as `personalsmartai://settings?importUrl=<encoded
 * share URL or token>`, which prefills — and auto-runs — the Settings import
 * instead of forcing a manual paste.
 */
export const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['personalsmartai://'],
  config: {
    screens: {
      Chat: 'chat',
      Browser: 'browser',
      Models: 'models',
      Settings: 'settings',
      Memory: 'memory',
    },
  },
};

export type InitialRoute = 'loading' | 'onboarding' | 'app';

/**
 * The onboarding gate must wait for settings rehydration: reading
 * `hasOnboarded` before MMKV loads flashes OnboardingScreen at every cold
 * start for returning users.
 */
export function resolveInitialRoute(hasHydrated: boolean, hasOnboarded: boolean): InitialRoute {
  if (!hasHydrated) return 'loading';
  return hasOnboarded ? 'app' : 'onboarding';
}
