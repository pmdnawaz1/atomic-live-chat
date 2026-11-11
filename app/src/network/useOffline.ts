import { useEffect, useState } from 'react';
import * as Network from 'expo-network';

/**
 * True when the device reports no usable connection. Drives the offline
 * behavior docs/project-plan.md promised: grounding is disabled and the browser/search UI
 * says so instead of failing silently.
 */

export interface NetworkStateInput {
  isConnected?: boolean;
  /** False on captive portals; null/undefined while the OS hasn't determined it. */
  isInternetReachable?: boolean | null;
}

/**
 * Offline on any explicit negative signal. `isConnected` alone reads
 * captive-portal WiFi as online, so an explicit `isInternetReachable: false`
 * also counts. Unknown (null/undefined reachability) stays online — assuming
 * offline on unknowns would brick search on platforms slow to determine it.
 */
export function isOfflineState(state: NetworkStateInput): boolean {
  if (state.isConnected === false) return true;
  if (state.isInternetReachable === false) return true;
  return false;
}

export type OfflineListener = (offline: boolean) => void;

const listeners = new Set<OfflineListener>();
/** Shared snapshot; starts offline, matching the hook's initial state below. */
let snapshot = true;

function publish(next: boolean): void {
  if (next === snapshot) return;
  snapshot = next;
  for (const cb of [...listeners]) {
    try {
      cb(next);
    } catch {
      // A listener bug must never break connectivity reporting for everyone else.
    }
  }
}

/**
 * Feeds one OS network report through the shared snapshot and notifies
 * transition listeners. The hook calls this; tests drive it directly.
 */
export function ingestNetworkState(state: NetworkStateInput): boolean {
  const next = isOfflineState(state);
  publish(next);
  return next;
}

/**
 * Mid-flow transition signal: in-flight search/fetch/downloads subscribe and
 * abort or pause when the device flips offline mid-operation.
 */
export function addOfflineListener(cb: OfflineListener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Current offline value for non-React callers (fetch layers, job loops). */
export function getOfflineSnapshot(): boolean {
  return snapshot;
}

export function useOffline(): boolean {
  // Assume offline until the first probe resolves: a cold offline boot must
  // never flash online UI or start web work it cannot finish.
  const [offline, setOffline] = useState(true);

  useEffect(() => {
    let subscription: { remove(): void } | undefined;
    (async () => {
      try {
        const state = await Network.getNetworkStateAsync();
        // ingest publishes to subscribers first, then this mount follows.
        setOffline(ingestNetworkState(state));
        subscription = Network.addNetworkStateListener((s) => {
          setOffline(ingestNetworkState(s));
        });
      } catch {
        // If the module is unavailable, assume online rather than bricking
        // search for everyone.
        publish(false);
        setOffline(false);
      }
    })();
    return () => subscription?.remove();
  }, []);

  return offline;
}
