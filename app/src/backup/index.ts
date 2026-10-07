/**
 * Save backups to, and load them from, the phone's own storage.
 *
 * Android: the system folder picker (Storage Access Framework) — the user
 * picks Downloads, a USB drive, any folder, and the file is written straight
 * there. Elsewhere (or if the picker is unavailable): the share sheet, which
 * includes "Save to Files". No network involved at any point.
 */
import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useChatStore } from '../store/chatStore';
import { useMemoryStore } from '../store/memoryStore';
import { useSettingsStore } from '../store/settingsStore';
import type { ChatThread } from '../types';
import {
  BackupError,
  backupFileName,
  buildBackup,
  mergeBackupThreads,
  parseBackup,
  type Backup,
} from './format';

export { BackupError } from './format';

export type SaveResult = 'saved' | 'shared' | 'cancelled';

async function saveJsonFile(fileName: string, json: string): Promise<SaveResult> {
  if (Platform.OS === 'android') {
    const saf = FileSystem.StorageAccessFramework;
    const permission = await saf.requestDirectoryPermissionsAsync();
    if (!permission.granted) return 'cancelled';
    const uri = await saf.createFileAsync(
      permission.directoryUri,
      fileName.replace(/\.json$/, ''),
      'application/json'
    );
    await FileSystem.writeAsStringAsync(uri, json);
    return 'saved';
  }
  const uri = `${FileSystem.cacheDirectory}${fileName}`;
  await FileSystem.writeAsStringAsync(uri, json);
  await Sharing.shareAsync(uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: 'Save backup',
  });
  return 'shared';
}

/** Everything: all chats, pinned memory, preferences (never API keys or tokens). */
export async function exportEverything(): Promise<{ result: SaveResult; chats: number }> {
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
  const result = await saveJsonFile(backupFileName('all'), JSON.stringify(backup, null, 2));
  return { result, chats: threads.length };
}

/** One conversation, every branch and version included — loadable on any phone. */
export async function exportChat(thread: ChatThread): Promise<SaveResult> {
  const backup = buildBackup({ kind: 'chat', threads: [thread] });
  return saveJsonFile(backupFileName('chat', thread.title), JSON.stringify(backup, null, 2));
}

/** Lets the user pick a backup file and returns it parsed (nothing applied yet). */
export async function pickBackupFile(): Promise<{ backup: Backup; skippedThreads: number } | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });
  if (res.canceled || !res.assets?.length) return null;
  const uri = res.assets[0]!.uri;
  let raw: string;
  try {
    raw = await FileSystem.readAsStringAsync(uri);
  } catch {
    throw new BackupError("Couldn't read that file.");
  }
  return parseBackup(raw);
}

export interface ImportSummary {
  added: number;
  updated: number;
  unchanged: number;
  skipped: number;
  memoryAdded: number;
}

/** Applies a parsed backup: merges chats (never deletes), adds memory, restores preferences. */
export function applyBackup(parsed: { backup: Backup; skippedThreads: number }): ImportSummary {
  const { backup, skippedThreads } = parsed;
  const chat = useChatStore.getState();
  const merged = mergeBackupThreads(chat.threads, backup.threads);
  useChatStore.setState({ threads: merged.threads });

  const memory = useMemoryStore.getState();
  const before = memory.pinnedNotes.length;
  for (const note of backup.memory) memory.addNote(note);
  const memoryAdded = useMemoryStore.getState().pinnedNotes.length - before;

  if (backup.kind === 'all') {
    const s = useSettingsStore.getState();
    const { activePersonaId, activeModelId, searchProviderId, appearance } = backup.settings;
    if (activePersonaId) s.setActivePersona(activePersonaId);
    if (activeModelId) s.setActiveModel(activeModelId);
    if (searchProviderId) s.setSearchProvider(searchProviderId);
    if (appearance) s.setAppearance(appearance);
  }

  return {
    added: merged.added,
    updated: merged.updated,
    unchanged: merged.unchanged,
    skipped: skippedThreads,
    memoryAdded,
  };
}
