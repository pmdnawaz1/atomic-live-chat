import { Alert } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { probe } from '../logging/probes';
import { ChatThread, MessageNode } from '../types';
import { getPath } from '../store/messageTree';
import { PERSONAS } from '../personas';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

// Metro never defines a global `require` (only `__r`, keyed by numeric
// module id), so the old `globalThis.require(name)` lookup always returned
// null and every caller fell back to "unavailable". Import statically instead;
// callers keep their null checks as defensive fallbacks.
const MODULES: Record<string, unknown> = {
  'expo-file-system/legacy': FileSystemLegacy,
  'expo-print': Print,
  'expo-sharing': Sharing,
};

function tryRequire(id: string): unknown {
  return MODULES[id] ?? null;
}

/**
 * Clipboard fallback when file sharing is missing or failed. 'unavailable'
 * is real: on a device where the clipboard write itself throws, the caller
 * must say export failed instead of claiming a copy happened.
 */
async function copyToClipboard(markdown: string): Promise<'copied' | 'unavailable'> {
  try {
    await Clipboard.setStringAsync(markdown);
    return 'copied';
  } catch {
    return 'unavailable';
  }
}

function threadToMarkdown(thread: ChatThread): string {
  const persona = PERSONAS[thread.personaId];
  const path = getPath(thread, thread.activeLeafId);
  const lines = [`# ${thread.title}`, '', `_Persona: ${persona.label}_`, ''];
  for (const n of path) {
    lines.push(n.role === 'user' ? '## You' : '## Assistant', '');
    if (n.attachment) lines.push(`_Attached: ${n.attachment.label}_`, '');
    lines.push(n.content, '');
    if (n.citations?.length) {
      if (n.citationsStale) lines.push('_Sources were cached and may be outdated._');
      for (const [i, c] of n.citations.entries()) {
        lines.push(`[${i + 1}] ${c.title} — ${c.url}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

function messageToMarkdown(node: MessageNode): string {
  const attached = node.attachment ? `Attached: ${node.attachment.label}\n\n` : '';
  return node.role === 'user' ? `**You:**\n\n${attached}${node.content}` : `${node.content}`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Shares a markdown (or PDF) export through the native share sheet.
 * Returns 'shared', 'copied' (file APIs missing — content went to clipboard
 * instead), or 'unavailable'.
 */
async function shareThreadFile(
  thread: ChatThread,
  format: 'md' | 'pdf'
): Promise<'shared' | 'copied' | 'unavailable'> {
  const markdown = threadToMarkdown(thread);
  const FS = tryRequire('expo-file-system/legacy') as {
    cacheDirectory?: string;
    writeAsStringAsync?: (uri: string, content: string) => Promise<void>;
  } | null;
  const Sharing = tryRequire('expo-sharing') as {
    shareAsync?: (url: string) => Promise<void>;
  } | null;

  if (!FS?.cacheDirectory || !FS?.writeAsStringAsync || !Sharing?.shareAsync) {
    return copyToClipboard(markdown);
  }

  try {
    const safeName =
      thread.title
        .replace(/[^\w\- ]+/g, '')
        .trim()
        .slice(0, 40) || 'chat';
    if (format === 'pdf') {
      const Print = tryRequire('expo-print') as {
        printToFileAsync?: (options: { html: string }) => Promise<{ uri: string }>;
      } | null;
      if (!Print?.printToFileAsync) {
        return copyToClipboard(markdown);
      }
      const { uri } = await Print.printToFileAsync({
        html: `<html><body><pre style="font-size:12px;white-space:pre-wrap;">${escapeHtml(markdown)}</pre></body></html>`,
      });
      await Sharing.shareAsync(uri);
      return 'shared';
    }
    const uri = `${FS.cacheDirectory}${safeName}.md`;
    await FS.writeAsStringAsync(uri, markdown);
    await Sharing.shareAsync(uri);
    return 'shared';
  } catch {
    return copyToClipboard(markdown);
  }
}

export async function shareMessageFile(node: MessageNode): Promise<void> {
  const FS = tryRequire('expo-file-system/legacy') as {
    cacheDirectory?: string;
    writeAsStringAsync?: (uri: string, content: string) => Promise<void>;
  } | null;
  const Sharing = tryRequire('expo-sharing') as {
    shareAsync?: (url: string) => Promise<void>;
  } | null;
  const markdown = messageToMarkdown(node);
  if (!FS?.cacheDirectory || !FS?.writeAsStringAsync || !Sharing?.shareAsync) {
    await Clipboard.setStringAsync(markdown);
    probe('export.message', false, 'no-share-apis');
    Alert.alert('Export', 'File sharing is unavailable — message copied instead.');
    return;
  }
  try {
    const uri = `${FS.cacheDirectory}message-${node.id}.md`;
    await FS.writeAsStringAsync(uri, markdown);
    await Sharing.shareAsync(uri);
    probe('export.message');
  } catch {
    await Clipboard.setStringAsync(markdown);
    probe('export.message', false, 'share-failed');
    Alert.alert('Export', 'Export failed — message copied instead.');
  }
}

/**
 * Shares arbitrary text as a `.md` file. Returns 'copied' when file sharing
 * is unavailable (content went to the clipboard instead).
 */
export async function shareTextAsFile(
  fileName: string,
  text: string
): Promise<'shared' | 'copied'> {
  const FS = tryRequire('expo-file-system/legacy') as {
    cacheDirectory?: string;
    writeAsStringAsync?: (uri: string, content: string) => Promise<void>;
  } | null;
  const Sharing = tryRequire('expo-sharing') as {
    shareAsync?: (url: string) => Promise<void>;
  } | null;
  if (!FS?.cacheDirectory || !FS?.writeAsStringAsync || !Sharing?.shareAsync) {
    await Clipboard.setStringAsync(text);
    return 'copied';
  }
  try {
    const safe =
      fileName
        .replace(/[^\w\-. ]+/g, '')
        .trim()
        .slice(0, 40) || 'shared';
    const uri = `${FS.cacheDirectory}${safe}.md`;
    await FS.writeAsStringAsync(uri, text);
    await Sharing.shareAsync(uri);
    return 'shared';
  } catch {
    await Clipboard.setStringAsync(text);
    return 'copied';
  }
}

/** Thread export entry point for UI: shares a file, or tells the user what happened. */
export async function exportThread(thread: ChatThread, format: 'md' | 'pdf'): Promise<void> {
  const outcome = await shareThreadFile(thread, format);
  probe('export.thread', outcome === 'shared', `${format}:${outcome}`);
  if (outcome === 'copied') {
    Alert.alert('Export', 'File sharing is unavailable — chat copied as Markdown instead.');
  } else if (outcome === 'unavailable') {
    Alert.alert('Export', 'Export is unavailable on this device.');
  }
}
