/**
 * Debug bridge: writes the phone's conversations to a file the desktop
 * analysis pipeline can pull (adb → scripts/analyze/device.mjs).
 *
 * Debug builds only. The file lands in the app's own sandbox
 * (`files/conversations-backup.json`) and holds the same content as a normal
 * backup — chats, pinned memory and preferences, never API keys or tokens.
 */
import * as FileSystem from 'expo-file-system/legacy';
import { buildBackup } from '../backup/format';
import { useChatStore } from '../store/chatStore';
import { useMemoryStore } from '../store/memoryStore';
import { useSettingsStore } from '../store/settingsStore';

/** File name inside the app's documents directory. */
export const DEV_EXPORT_FILENAME = 'conversations-backup.json';

/** The backup as JSON — the same shape the app's own backup file has. */
export function buildDevBackupJson(): string {
  const { threads } = useChatStore.getState();
  const { pinnedNotes } = useMemoryStore.getState();
  const s = useSettingsStore.getState();
  const backup = buildBackup({
    kind: 'all',
    threads,
    memory: pinnedNotes,
    settings: {
      activePersonaId: s.activePersonaId,
      activeModelId: s.activeModelId,
      searchProviderId: s.searchProviderId,
      appearance: s.appearance,
    },
  });
  return JSON.stringify(backup, null, 2);
}

/**
 * Writes the backup to the app's documents directory and returns its path.
 * Returns null when the write fails — the app must never break because the
 * debug export did not work.
 */
export async function writeDevBackup(): Promise<string | null> {
  try {
    const uri = `${FileSystem.documentDirectory}${DEV_EXPORT_FILENAME}`;
    await FileSystem.writeAsStringAsync(uri, buildDevBackupJson());
    return uri;
  } catch {
    return null;
  }
}
