import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { ChatThread, MessageNode, PersonaId, SearchResult, LegacyChatMessage } from '../types';
import { zustandMmkvStorage } from './storage';
import { deleteBranch as deleteBranchInTree, resolveDeepestLeaf } from './messageTree';

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface ChatState {
  threads: ChatThread[];
  activeThreadId: string | null;
  createThread: (personaId: PersonaId, modelId: string) => string;
  /** Adds a new node under `parentId` (null = new root) and makes it the active leaf. */
  addMessage: (
    threadId: string,
    parentId: string | null,
    message: { role: 'user' | 'assistant'; content: string; citations?: SearchResult[] }
  ) => string;
  updateMessageContent: (threadId: string, nodeId: string, content: string) => void;
  /** Rewinds/advances the displayed tip to an exact node (e.g. "edit" rewinding to a parent). */
  setActiveLeaf: (threadId: string, tipId: string | null) => void;
  /** Switches to a sibling of `nodeId` at the same position, descending to its last-viewed depth. */
  switchToSibling: (threadId: string, siblingId: string) => void;
  deleteBranch: (threadId: string, nodeId: string) => void;
  setActiveThread: (threadId: string | null) => void;
  deleteThread: (threadId: string) => void;
}

function touchThread(thread: ChatThread, patch: Partial<ChatThread>): ChatThread {
  return { ...thread, ...patch, updatedAt: Date.now() };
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
              title: isFirstUserNode ? message.content.slice(0, 40) : t.title,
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
        set((state) => ({
          threads: state.threads.filter((t) => t.id !== threadId),
          activeThreadId: get().activeThreadId === threadId ? null : get().activeThreadId,
        }));
      },
    }),
    {
      name: 'chat-threads',
      storage: createJSONStorage(() => zustandMmkvStorage),
      version: 2,
      migrate: (persisted: unknown, version) => {
        if (version >= 2) return persisted as { threads: ChatThread[]; activeThreadId: string | null };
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
        return { threads, activeThreadId: old.activeThreadId ?? null };
      },
    }
  )
);
