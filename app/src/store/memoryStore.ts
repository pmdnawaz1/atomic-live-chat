import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { zustandMmkvStorage } from './storage';

/**
 * Pinned user facts/preferences ("memory") independent of any one thread's
 * lifecycle. They survive trimming and compaction and always ride in the
 * system-side context of every new turn (see AssistantSession.preparePrompt).
 * On-device only, encrypted at rest like everything else in MMKV.
 */
interface MemoryState {
  pinnedNotes: string[];
  addNote: (note: string) => void;
  removeNote: (index: number) => void;
}

export const useMemoryStore = create<MemoryState>()(
  persist(
    (set) => ({
      pinnedNotes: [],
      addNote: (note) => {
        const trimmed = note.trim().slice(0, 500);
        if (!trimmed) return;
        set((state) =>
          state.pinnedNotes.includes(trimmed)
            ? state
            : { pinnedNotes: [...state.pinnedNotes, trimmed] }
        );
      },
      removeNote: (index) =>
        set((state) => ({ pinnedNotes: state.pinnedNotes.filter((_, i) => i !== index) })),
    }),
    {
      name: 'memory',
      storage: createJSONStorage(() => zustandMmkvStorage),
    }
  )
);
