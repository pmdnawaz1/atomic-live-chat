import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { zustandMmkvStorage } from './storage';
import { probe } from '../logging/probes';

/**
 * Pinned user facts/preferences ("memory") independent of any one thread's
 * lifecycle. They survive trimming and compaction and always ride in the
 * system-side context of every new turn (see AssistantSession.preparePrompt).
 * On-device only, encrypted at rest like everything else in MMKV.
 */
interface MemoryState {
  pinnedNotes: string[];
  addNote: (note: string) => void;
  /** Replaces the note at `index` in place (edit affordance); no-op on bad index/empty text. */
  updateNote: (index: number, note: string) => void;
  removeNote: (index: number) => void;
}

export const useMemoryStore = create<MemoryState>()(
  persist(
    (set) => ({
      pinnedNotes: [],
      addNote: (note) => {
        const trimmed = note.trim().slice(0, 500);
        if (!trimmed) return;
        probe('memory.note-add', true, trimmed.slice(0, 60));
        set((state) =>
          state.pinnedNotes.includes(trimmed)
            ? state
            : { pinnedNotes: [...state.pinnedNotes, trimmed] }
        );
      },
      updateNote: (index, note) => {
        const trimmed = note.trim().slice(0, 500);
        if (!trimmed) return;
        set((state) => {
          if (index < 0 || index >= state.pinnedNotes.length) return state;
          if (state.pinnedNotes[index] === trimmed) return state;
          const pinnedNotes = [...state.pinnedNotes];
          pinnedNotes[index] = trimmed;
          return { pinnedNotes };
        });
      },
      removeNote: (index) => {
        probe('memory.note-delete');
        set((state) => ({ pinnedNotes: state.pinnedNotes.filter((_, i) => i !== index) }));
      },
    }),
    {
      name: 'memory',
      storage: createJSONStorage(() => zustandMmkvStorage),
    }
  )
);
