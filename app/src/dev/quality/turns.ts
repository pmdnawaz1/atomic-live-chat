/**
 * Turns out of a conversation tree.
 *
 * A device backup stores threads as node trees (edits and regenerations
 * create siblings). For analysis we want every user→assistant pair, tagged
 * with whether it is the branch the user actually saw ('active') or an
 * alternative version ('alternate') — the alternates are free A/B pairs:
 * same question, different answer, one of them usually shows the bug.
 */
import type { ChatThread, MessageNode, SearchResult } from '../../types';
import type { ConversationTurn } from './types';

/** Node ids on the path from the root to the thread's active leaf. */
function activePath(thread: ChatThread): Set<string> {
  const path = new Set<string>();
  let id = thread.activeLeafId;
  while (id) {
    const node = thread.nodes[id];
    if (!node || path.has(id)) break;
    path.add(id);
    id = node.parentId;
  }
  return path;
}

/** Every user→assistant pair in a thread, oldest first. */
export function extractThreadTurns(thread: ChatThread): ConversationTurn[] {
  const active = activePath(thread);
  const pairs: ConversationTurn[] = [];
  for (const node of Object.values(thread.nodes)) {
    if (node.role !== 'assistant' || !node.parentId) continue;
    const parent = thread.nodes[node.parentId];
    if (!parent || parent.role !== 'user') continue;
    pairs.push({
      threadId: thread.id,
      threadTitle: thread.title,
      personaId: thread.personaId,
      modelId: thread.modelId,
      question: parent.content,
      reply: node.content,
      citations: node.citations ?? [],
      citationsStale: node.citationsStale === true,
      branch: active.has(node.id) ? 'active' : 'alternate',
      createdAt: node.createdAt,
      index: 0,
    });
  }
  pairs.sort((a, b) => a.createdAt - b.createdAt);
  pairs.forEach((p, i) => {
    p.index = i + 1;
  });
  return pairs;
}

/** Turns of every thread in a backup, in thread order. */
export function extractTurns(threads: ChatThread[]): ConversationTurn[] {
  return threads.flatMap((t) => extractThreadTurns(t));
}

/** The user turn that precedes an assistant node (for follow-up checks). */
export function precedingUserTurn(thread: ChatThread, node: MessageNode): MessageNode | null {
  let id = node.parentId;
  while (id) {
    const n = thread.nodes[id];
    if (!n) return null;
    if (n.role === 'user') return n;
    id = n.parentId;
  }
  return null;
}
