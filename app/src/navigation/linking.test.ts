import { describe, expect, it } from '@jest/globals';
import { linking, resolveInitialRoute } from './linking';

describe('deep-link config', () => {
  it('registers the personalsmartai:// scheme for every stack screen', () => {
    expect(linking.prefixes).toContain('personalsmartai://');
    const screens = (linking.config as { screens: Record<string, string> }).screens;
    expect(screens).toEqual({
      Chat: 'chat',
      Browser: 'browser',
      Models: 'models',
      Settings: 'settings',
      Memory: 'memory',
    });
  });
});

describe('resolveInitialRoute', () => {
  it('holds on loading until settings rehydrate (no onboarding flash)', () => {
    expect(resolveInitialRoute(false, false)).toBe('loading');
    expect(resolveInitialRoute(false, true)).toBe('loading');
  });

  it('gates onboarding on the rehydrated flag', () => {
    expect(resolveInitialRoute(true, false)).toBe('onboarding');
    expect(resolveInitialRoute(true, true)).toBe('app');
  });
});
