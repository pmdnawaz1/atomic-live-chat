import { useEffect, useState } from 'react';
import * as Network from 'expo-network';

/**
 * True when the device reports no usable connection. Drives the offline
 * behavior docs/project-plan.md promised: grounding is disabled and the browser/search UI
 * says so instead of failing silently.
 */
export function useOffline(): boolean {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let subscription: { remove(): void } | undefined;
    (async () => {
      try {
        const state = await Network.getNetworkStateAsync();
        setOffline(state.isConnected === false);
        subscription = Network.addNetworkStateListener((s) => {
          setOffline(s.isConnected === false);
        });
      } catch {
        // If the module is unavailable, assume online rather than bricking
        // search for everyone.
        setOffline(false);
      }
    })();
    return () => subscription?.remove();
  }, []);

  return offline;
}
