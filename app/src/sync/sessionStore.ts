import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { zustandMmkvStorage } from '../store/storage';

export const DEFAULT_BASE_URL = 'http://localhost:3000';

/**
 * Non-sensitive account/session state. Tokens live in SecureStore
 * (see tokenStore.ts); this store only keeps who/where so signed-out
 * behavior stays exactly as today: everything here is null by default and
 * the sync engine never runs until sign-in.
 */
interface SessionState {
  userId: string | null;
  email: string | null;
  baseUrl: string;
  signIn: (input: { userId: string; email: string }) => void;
  signOut: () => void;
  setBaseUrl: (baseUrl: string) => void;
}

export const useSessionStore = create<SessionState>()(
  persist(
    (set) => ({
      userId: null,
      email: null,
      baseUrl: DEFAULT_BASE_URL,
      signIn: (input) => set({ userId: input.userId, email: input.email }),
      signOut: () => set({ userId: null, email: null }),
      setBaseUrl: (baseUrl) =>
        set({ baseUrl: baseUrl.trim().replace(/\/+$/, '') || DEFAULT_BASE_URL }),
    }),
    {
      name: 'account-session',
      storage: createJSONStorage(() => zustandMmkvStorage),
      version: 1,
    }
  )
);
