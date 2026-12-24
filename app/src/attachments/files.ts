import type { ChatThread } from '../types';
/**
 * Staged-file persistence: picked files are copied into app storage at
 * attach time so chat bubbles can preview them later (rendered thumbnails,
 * tap-to-read extracted text) even after the OS picker cache is cleared.
 * Callers delete staged files on remove/replace; files referenced by sent
 * messages stay for the life of the thread.
 */
export const ATTACHMENTS_DIR = 'attachments/';

/** Prefixes bare filesystem paths so native modules get a URI they accept. */
export function ensureFileUri(uri: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(uri) ? uri : `file://${uri}`;
}

export function sanitizeFileLabel(label: string): string {
  const base = label.split('/').pop()?.split('\\').pop() ?? 'file';
  const clean = base.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return clean || 'file';
}

export function stagedFileName(label: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${Date.now().toString(36)}-${rand}-${sanitizeFileLabel(label)}`;
}

export interface FileStore {
  documentDirectory?: string | null;
  makeDirectoryAsync?: (uri: string, options?: { intermediates?: boolean }) => Promise<void>;
  copyAsync?: (options: { from: string; to: string }) => Promise<void>;
  deleteAsync?: (uri: string) => Promise<void>;
}

/** Copies a picked (or rendered) file into app storage; returns its new URI. */
export async function persistFileCopy(
  fs: FileStore,
  fromUri: string,
  label: string
): Promise<string> {
  const root = fs.documentDirectory;
  if (!root || !fs.makeDirectoryAsync || !fs.copyAsync) {
    throw new Error('File storage is not available in this build.');
  }
  const dir = `${root}${ATTACHMENTS_DIR}`;
  await fs.makeDirectoryAsync(dir, { intermediates: true });
  const to = `${dir}${stagedFileName(label)}`;
  await fs.copyAsync({ from: ensureFileUri(fromUri), to });
  return to;
}

/** Best-effort delete for staged files that never made it onto a message. */
export async function deleteFileQuietly(fs: FileStore, uri: string | undefined): Promise<void> {
  if (!uri || !fs.deleteAsync) return;
  try {
    await fs.deleteAsync(uri);
  } catch {
    // Already gone — staged files must never break the composer.
  }
}

/** Delete only app-owned files no surviving thread references. */
export function removeThreadFiles(fs: FileStore, threads: ChatThread[], id?: string): void {
  if (!fs.documentDirectory) return;
  const root = fs.documentDirectory + ATTACHMENTS_DIR;
  const removed = new Set<string>();
  const kept = new Set<string>();
  for (const thread of threads) {
    const files = id === undefined || thread.id === id ? removed : kept;
    for (const node of Object.values(thread.nodes)) {
      for (const uri of [node.attachment?.file, node.attachment?.thumb]) {
        if (uri?.startsWith(root) && /^[a-z0-9_-][a-z0-9._-]*$/i.test(uri.slice(root.length)))
          files.add(uri);
      }
    }
  }
  for (const uri of removed) if (!kept.has(uri)) void deleteFileQuietly(fs, uri);
}
