import * as FileSystem from 'expo-file-system/legacy';
import { removeThreadFiles } from '../attachments/files';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { ChatThread, MessageNode, PersonaId, SearchResult, LegacyChatMessage } from '../types';
import { zustandMmkvStorage } from './storage';
import { deleteBranch as deleteBranchInTree, makeTitle, resolveDeepestLeaf } from './messageTree';

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface ChatState {
  threads: ChatThread[];
  activeThreadId: string | null;
  /** Unsent composer text per thread — restored when switching back. */
  drafts: Record<string, string>;
  createThread: (personaId: PersonaId, modelId: string) => string;
  /** Adds a new node under `parentId` (null = new root) and makes it the active leaf. */
  addMessage: (
    threadId: string,
    parentId: string | null,
    message: {
      role: 'user' | 'assistant';
      content: string;
      citations?: SearchResult[];
      citationsStale?: boolean;
      attachment?: MessageNode['attachment'];
    }
  ) => string;
  updateMessageContent: (threadId: string, nodeId: string, content: string) => void;
  /** Rewinds/advances the displayed tip to an exact node (e.g. "edit" rewinding to a parent). */
  setActiveLeaf: (threadId: string, tipId: string | null) => void;
  /** Switches to a sibling of `nodeId` at the same position, descending to its last-viewed depth. */
  switchToSibling: (threadId: string, siblingId: string) => void;
  deleteBranch: (threadId: string, nodeId: string) => void;
  setActiveThread: (threadId: string | null) => void;
  deleteThread: (threadId: string) => void;
  setThreadPersona: (threadId: string, personaId: PersonaId) => void;
  renameThread: (threadId: string, title: string) => void;
  deleteAllThreads: () => void;
  setThreadModel: (threadId: string, modelId: string) => void;
  setMessageCitations: (
    threadId: string,
    nodeId: string,
    citations: SearchResult[],
    citationsStale?: boolean
  ) => void;
  setDraft: (threadId: string, text: string) => void;
  clearDraft: (threadId: string) => void;
  /**
   * Inserts an externally sourced thread (share-link import) as a brand-new
   * local thread with a fresh id. Returns the new id.
   */
  importThread: (input: {
    title: string;
    personaId: PersonaId;
    modelId: string;
    nodes: Record<string, MessageNode>;
    rootIds: string[];
    activeLeafId: string | null;
    createdAt: number;
    updatedAt: number;
  }) => string;
  /**
   * Replaces a thread's whole history with a single summary node (manual
   * "Compact conversation"). Returns the new node so the caller can reseed
   * the LLM session from exactly what's stored.
   */
  compactThread: (threadId: string, summary: string) => MessageNode | null;
}

function touchThread(thread: ChatThread, patch: Partial<ChatThread>): ChatThread {
  return { ...thread, ...patch, updatedAt: Date.now() };
}

export const useChatStore = create<ChatState>()(
  persist(
    (set, get) => ({
      threads: [],
      activeThreadId: null,
      drafts: {},

      createThread: (personaId, modelId) => {
        const id = newId();
        const now = Date.now();
        const thread: ChatThread = {
          id,
          title: 'New chat',
          personaId,
          modelId,
          nodes: {},
          rootIds: [],
          activeLeafId: null,
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({ threads: [thread, ...state.threads], activeThreadId: id }));
        return id;
      },

      addMessage: (threadId, parentId, message) => {
        const id = newId();
        const createdAt = Date.now();
        const node: MessageNode = { id, parentId, childIds: [], ...message, createdAt };

        set((state) => ({
          threads: state.threads.map((t) => {
            if (t.id !== threadId) return t;
            const nodes = { ...t.nodes, [id]: node };
            const rootIds = parentId ? t.rootIds : [...t.rootIds, id];
            if (parentId && nodes[parentId]) {
              nodes[parentId] = { ...nodes[parentId], childIds: [...nodes[parentId].childIds, id] };
            }
            const isFirstUserNode = message.role === 'user' && t.title === 'New chat';
            return touchThread(t, {
              nodes,
              rootIds,
              activeLeafId: id,
              title: isFirstUserNode ? makeTitle(message.content) : t.title,
            });
          }),
        }));
        return id;
      },

      updateMessageContent: (threadId, nodeId, content) => {
        set((state) => ({
          threads: state.threads.map((t) =>
            t.id === threadId && t.nodes[nodeId]
              ? { ...t, nodes: { ...t.nodes, [nodeId]: { ...t.nodes[nodeId], content } } }
              : t
          ),
        }));
      },

      setActiveLeaf: (threadId, tipId) => {
        set((state) => ({
          threads: state.threads.map((t) =>
            t.id === threadId ? touchThread(t, { activeLeafId: tipId }) : t
          ),
        }));
      },

      switchToSibling: (threadId, siblingId) => {
        const thread = get().threads.find((t) => t.id === threadId);
        if (!thread) return;
        const target = resolveDeepestLeaf(thread, siblingId);
        set((state) => ({
          threads: state.threads.map((t) =>
            t.id === threadId ? touchThread(t, { activeLeafId: target }) : t
          ),
        }));
      },

      deleteBranch: (threadId, nodeId) => {
        set((state) => ({
          threads: state.threads.map((t) => {
            if (t.id !== threadId) return t;
            const result = deleteBranchInTree(t, nodeId);
            return touchThread(t, result);
          }),
        }));
      },

      setActiveThread: (threadId) => set({ activeThreadId: threadId }),

      deleteThread: (threadId) => {
        removeThreadFiles(FileSystem, get().threads, threadId);
        set((state) => {
          const drafts = { ...state.drafts };
          delete drafts[threadId];
          return {
            threads: state.threads.filter((t) => t.id !== threadId),
            activeThreadId: get().activeThreadId === threadId ? null : get().activeThreadId,
            drafts,
          };
        });
      },

      renameThread: (threadId, title) => {
        const clean = title.replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!clean) return;
        set((state) => ({
          threads: state.threads.map((t) =>
            t.id === threadId ? touchThread(t, { title: clean }) : t
          ),
        }));
      },

      deleteAllThreads: () => {
        removeThreadFiles(FileSystem, get().threads);
        set({ threads: [], activeThreadId: null, drafts: {} });
      },

      setThreadPersona: (threadId, personaId) => {
        set((state) => ({
          threads: state.threads.map((t) =>
            t.id === threadId ? touchThread(t, { personaId }) : t
          ),
        }));
      },

      setThreadModel: (threadId, modelId) => {
        set((state) => ({
          threads: state.threads.map((t) => (t.id === threadId ? touchThread(t, { modelId }) : t)),
        }));
      },

      setMessageCitations: (threadId, nodeId, citations, citationsStale) => {
        set((state) => ({
          threads: state.threads.map((t) =>
            t.id === threadId && t.nodes[nodeId]
              ? {
                  ...t,
                  nodes: {
                    ...t.nodes,
                    [nodeId]: { ...t.nodes[nodeId], citations, citationsStale },
                  },
                }
              : t
          ),
        }));
      },

      setDraft: (threadId, text) => {
        if (!text) {
          get().clearDraft(threadId);
          return;
        }
        set((state) => ({ drafts: { ...state.drafts, [threadId]: text } }));
      },

      clearDraft: (threadId) => {
        set((state) => {
          if (!(threadId in state.drafts)) return state;
          const drafts = { ...state.drafts };
          delete drafts[threadId];
          return { drafts };
        });
      },

      importThread: (input) => {
        const id = newId();
        const now = Date.now();
        const thread: ChatThread = {
          id,
          title: input.title || 'Imported chat',
          personaId: input.personaId,
          modelId: input.modelId,
          nodes: input.nodes,
          rootIds: input.rootIds,
          activeLeafId: input.activeLeafId,
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({ threads: [thread, ...state.threads], activeThreadId: id }));
        return id;
      },

      compactThread: (threadId, summary) => {
        const node: MessageNode = {
          id: newId(),
          parentId: null,
          childIds: [],
          role: 'assistant',
          content: `Conversation summary so far:\n${summary.trim()}`,
          createdAt: Date.now(),
        };
        let created: MessageNode | null = null;
        set((state) => ({
          threads: state.threads.map((t) => {
            if (t.id !== threadId) return t;
            created = node;
            return touchThread(t, {
              nodes: { [node.id]: node },
              rootIds: [node.id],
              activeLeafId: node.id,
            });
          }),
        }));
        return created;
      },
    }),
    {
      name: 'chat-threads',
      storage: createJSONStorage(() => zustandMmkvStorage),
      version: 3,
      migrate: (persisted: unknown, version) => {
        if (version >= 3) {
          return persisted as {
            threads: ChatThread[];
            activeThreadId: string | null;
            drafts: Record<string, string>;
          };
        }
        if (version >= 2) {
          const v2 = persisted as {
            threads: ChatThread[];
            activeThreadId: string | null;
          };
          return { ...v2, drafts: {} };
        }
        const old = persisted as {
          threads?: (Omit<ChatThread, 'nodes' | 'rootIds' | 'activeLeafId'> & {
            messages?: LegacyChatMessage[];
          })[];
          activeThreadId: string | null;
        };
        const threads: ChatThread[] = (old.threads ?? []).map((t) => {
          const nodes: Record<string, MessageNode> = {};
          const rootIds: string[] = [];
          let previousId: string | null = null;
          for (const m of t.messages ?? []) {
            if (m.role === 'system') continue;
            const node: MessageNode = {
              id: m.id,
              parentId: previousId,
              childIds: [],
              role: m.role,
              content: m.content,
              createdAt: m.createdAt,
              citations: m.citations,
            };
            nodes[m.id] = node;
            if (previousId) nodes[previousId] = { ...nodes[previousId], childIds: [m.id] };
            else rootIds.push(m.id);
            previousId = m.id;
          }
          return {
            id: t.id,
            title: t.title,
            personaId: t.personaId,
            modelId: t.modelId,
            createdAt: t.createdAt,
            updatedAt: t.updatedAt,
            nodes,
            rootIds,
            activeLeafId: previousId,
          };
        });
        return { threads, activeThreadId: old.activeThreadId ?? null, drafts: {} };
      },
    }
  )
);
