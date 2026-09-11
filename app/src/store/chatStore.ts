import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { ChatMessage, ChatThread, PersonaId } from '../types';
import { zustandMmkvStorage } from './storage';

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface ChatState {
  threads: ChatThread[];
  activeThreadId: string | null;
  createThread: (personaId: PersonaId, modelId: string) => string;
  addMessage: (threadId: string, message: Omit<ChatMessage, 'id' | 'createdAt'>) => string;
  updateMessageContent: (threadId: string, messageId: string, content: string) => void;
  /** Removes `fromMessageId` and every message after it (for edit/regenerate). */
  removeMessagesFrom: (threadId: string, fromMessageId: string) => void;
  setActiveThread: (threadId: string | null) => void;
  deleteThread: (threadId: string) => void;
}

export const useChatStore = create<ChatState>()(
  persist(
    (set, get) => ({
      threads: [],
      activeThreadId: null,

      createThread: (personaId, modelId) => {
        const id = newId();
        const now = Date.now();
        const thread: ChatThread = {
          id,
          title: 'New chat',
          personaId,
          modelId,
          messages: [],
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({ threads: [thread, ...state.threads], activeThreadId: id }));
        return id;
      },

      addMessage: (threadId, message) => {
        const id = newId();
        const createdAt = Date.now();
        set((state) => ({
          threads: state.threads.map((t) =>
            t.id === threadId
              ? {
                  ...t,
                  updatedAt: createdAt,
                  title:
                    t.title === 'New chat' && message.role === 'user'
                      ? message.content.slice(0, 40)
                      : t.title,
                  messages: [...t.messages, { ...message, id, createdAt }],
                }
              : t
          ),
        }));
        return id;
      },

      updateMessageContent: (threadId, messageId, content) => {
        set((state) => ({
          threads: state.threads.map((t) =>
            t.id === threadId
              ? {
                  ...t,
                  messages: t.messages.map((m) => (m.id === messageId ? { ...m, content } : m)),
                }
              : t
          ),
        }));
      },

      removeMessagesFrom: (threadId, fromMessageId) => {
        set((state) => ({
          threads: state.threads.map((t) => {
            if (t.id !== threadId) return t;
            const index = t.messages.findIndex((m) => m.id === fromMessageId);
            if (index === -1) return t;
            return { ...t, messages: t.messages.slice(0, index) };
          }),
        }));
      },

      setActiveThread: (threadId) => set({ activeThreadId: threadId }),

      deleteThread: (threadId) => {
        set((state) => ({
          threads: state.threads.filter((t) => t.id !== threadId),
          activeThreadId: get().activeThreadId === threadId ? null : get().activeThreadId,
        }));
      },
    }),
    {
      name: 'chat-threads',
      storage: createJSONStorage(() => zustandMmkvStorage),
    }
  )
);
