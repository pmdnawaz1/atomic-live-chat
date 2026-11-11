import { describe, expect, it, jest } from '@jest/globals';

jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(),
  addNetworkStateListener: jest.fn(),
}));

import {
  addOfflineListener,
  getOfflineSnapshot,
  ingestNetworkState,
  isOfflineState,
} from './useOffline';

describe('isOfflineState', () => {
  it('treats a disconnected link as offline', () => {
    expect(isOfflineState({ isConnected: false, isInternetReachable: false })).toBe(true);
    expect(isOfflineState({ isConnected: false })).toBe(true);
  });
  it('treats captive-portal WiFi (connected, unreachable) as offline', () => {
    expect(isOfflineState({ isConnected: true, isInternetReachable: false })).toBe(true);
  });
  it('stays online when reachable or undetermined', () => {
    expect(isOfflineState({ isConnected: true, isInternetReachable: true })).toBe(false);
    expect(isOfflineState({ isConnected: true, isInternetReachable: null })).toBe(false);
    expect(isOfflineState({ isConnected: true })).toBe(false);
  });
});

describe('offline transition signal', () => {
  it('notifies on flips only, and unsubscribe stops delivery', () => {
    ingestNetworkState({ isConnected: true }); // force an online baseline
    const seen: boolean[] = [];
    const unsubscribe = addOfflineListener((offline) => seen.push(offline));
    ingestNetworkState({ isConnected: true }); // repeat: silent
    expect(seen).toEqual([]);
    ingestNetworkState({ isConnected: true, isInternetReachable: false }); // flip
    ingestNetworkState({ isConnected: false }); // same value: silent
    expect(seen).toEqual([true]);
    expect(getOfflineSnapshot()).toBe(true);
    unsubscribe();
    ingestNetworkState({ isConnected: true });
    expect(seen).toEqual([true]);
  });

  it('isolates a throwing listener from the rest', () => {
    ingestNetworkState({ isConnected: true });
    const seen: boolean[] = [];
    const bad = addOfflineListener(() => {
      throw new Error('listener boom');
    });
    const good = addOfflineListener((offline) => seen.push(offline));
    expect(() => ingestNetworkState({ isConnected: false })).not.toThrow();
    expect(seen).toEqual([true]);
    bad();
    good();
  });
});
