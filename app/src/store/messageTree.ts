import { ChatThread, MessageNode } from '../types';

/** Ordered root→node path (inclusive) by walking `parentId` pointers. */
export function getPath(thread: ChatThread, tipId: string | null): MessageNode[] {
  if (!tipId) return [];
  const path: MessageNode[] = [];
  let current: MessageNode | undefined = thread.nodes[tipId];
  while (current) {
    path.push(current);
    current = current.parentId ? thread.nodes[current.parentId] : undefined;
  }
  return path.reverse();
}

/** Sibling ids of `nodeId` (including itself), in creation order. */
export function getSiblingIds(thread: ChatThread, nodeId: string): string[] {
  const node = thread.nodes[nodeId];
  if (!node) return [nodeId];
  return node.parentId ? (thread.nodes[node.parentId]?.childIds ?? [nodeId]) : thread.rootIds;
}

/** Descends through each node's most-recently-added child until a leaf. */
export function resolveDeepestLeaf(thread: ChatThread, nodeId: string): string {
  let current = thread.nodes[nodeId];
  while (current && current.childIds.length > 0) {
    const nextId = current.childIds[current.childIds.length - 1]!;
    const next = thread.nodes[nextId];
    if (!next) break;
    current = next;
  }
  return current?.id ?? nodeId;
}

/** Removes a node and its entire subtree; returns the new active leaf id. */
export function deleteBranch(
  thread: ChatThread,
  nodeId: string
): { nodes: Record<string, MessageNode>; rootIds: string[]; activeLeafId: string | null } {
  const node = thread.nodes[nodeId];
  if (!node) {
    return { nodes: thread.nodes, rootIds: thread.rootIds, activeLeafId: thread.activeLeafId };
  }

  const toRemove = new Set<string>();
  const stack = [nodeId];
  while (stack.length) {
    const id = stack.pop()!;
    toRemove.add(id);
    const n = thread.nodes[id];
    if (n) stack.push(...n.childIds);
  }

  const nodes: Record<string, MessageNode> = {};
  for (const [id, n] of Object.entries(thread.nodes)) {
    if (toRemove.has(id)) continue;
    // A surviving node's own children can't be in toRemove unless the node
    // itself is too (we collected the whole subtree above) — except its
    // *direct* child pointers still need pruning of the deleted subtree's root.
    nodes[id] = { ...n, childIds: n.childIds.filter((c) => !toRemove.has(c)) };
  }

  const rootIds = thread.rootIds.filter((id) => !toRemove.has(id));

  const activeLeafId = thread.activeLeafId && toRemove.has(thread.activeLeafId)
    ? node.parentId
    : thread.activeLeafId;

  return { nodes, rootIds, activeLeafId };
}
