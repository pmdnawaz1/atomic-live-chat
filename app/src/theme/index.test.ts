import { describe, expect, it, jest } from '@jest/globals';

jest.mock('react-native', () => ({ useColorScheme: jest.fn() }));
jest.mock('../store/settingsStore', () => ({ useSettingsStore: jest.fn() }));

import { resolveScheme } from './index';

describe('resolveScheme', () => {
  it('honors an explicit light/dark pick over the system scheme', () => {
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
  });

  it("follows the phone on 'system', defaulting to light when unknown", () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', 'light')).toBe('light');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('system', undefined)).toBe('light');
  });
});
