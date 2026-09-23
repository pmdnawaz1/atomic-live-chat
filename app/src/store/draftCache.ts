/**
 * Synchronous, in-memory-only composer drafts. The persisted `drafts` map in
 * chatStore covers blur/unmount/app-restart, but a persona/model switch
 * remounts the session in the same commit — the new mount's initializer runs
 * before the old mount's unmount-cleanup, so a persist-only draft would be
 * lost. This cache is written on every keystroke (no MMKV serialization cost)
 * and read by the initializer; the persisted copy remains the durable one.
 */
const cache: Record<string, string> = {};

export function setCachedDraft(threadId: string, text: string): void {
  if (text) cache[threadId] = text;
  else delete cache[threadId];
}

export function getCachedDraft(threadId: string): string | undefined {
  return cache[threadId];
}

export function clearCachedDraft(threadId: string): void {
  delete cache[threadId];
}
