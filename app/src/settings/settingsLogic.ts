import type { SearchProviderId } from '../types';
import type { SaveResult } from '../backup';

/**
 * Per-provider API-key drafts. A single draft shared across providers lets a
 * key typed for Brave be saved onto Tavily after a provider switch — drafts
 * stay keyed by provider so switching never leaks text between them.
 */
export type KeyDrafts = Partial<Record<SearchProviderId, string>>;

export function getKeyDraft(drafts: KeyDrafts, provider: SearchProviderId): string {
  return drafts[provider] ?? '';
}

export function setKeyDraft(
  drafts: KeyDrafts,
  provider: SearchProviderId,
  text: string
): KeyDrafts {
  if (!text) {
    const next = { ...drafts };
    delete next[provider];
    return next;
  }
  return { ...drafts, [provider]: text };
}

/** Alert copy for a backup export outcome; null means "stay silent". */
export function backupResultAlert(
  result: SaveResult,
  chats: number
): { title: string; body: string } | null {
  const chatWord = `${chats} chat${chats === 1 ? '' : 's'}`;
  if (result === 'saved') {
    return {
      title: 'Backup saved',
      body: `${chatWord}, your memory and preferences were saved to the folder you picked.`,
    };
  }
  if (result === 'shared') {
    // The non-Android share-sheet path: confirm instead of succeeding silently.
    return {
      title: 'Backup shared',
      body: `${chatWord}, your memory and preferences were sent to the share sheet — pick Save to Files to keep a copy.`,
    };
  }
  // 'cancelled': the user backed out of the picker; nothing to report.
  return null;
}

/** Every Field gets a screen-reader label, defaulting to its placeholder. */
export function resolveFieldLabel(explicitLabel: string | undefined, placeholder: string): string {
  const label = (explicitLabel ?? '').trim();
  return label ? label : placeholder;
}
