import { Alert } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';

/** Attachments ride the normal pending-context path, so no model changes. */
export const MAX_ATTACHMENT_CHARS = 8000;

function tryRequire(id: string): unknown {
  try {
    const r = (globalThis as unknown as { require?: (name: string) => unknown }).require;
    return r ? r(id) : null;
  } catch {
    return null;
  }
}

/** Pure: formats picked text as a context block, truncating oversized files. */
export function buildAttachmentBlock(
  name: string,
  text: string
): { label: string; block: string } {
  const trimmed = text.trim();
  const truncated = trimmed.length > MAX_ATTACHMENT_CHARS;
  const body = truncated ? `${trimmed.slice(0, MAX_ATTACHMENT_CHARS)}\n…[truncated]` : trimmed;
  return {
    label: name,
    block: `Attached file for context — ${name}:\n${body}`,
  };
}

/**
 * Picks a text-like file and reads it. Returns null on cancel; alerts (and
 * returns null) when the file can't be read or isn't text. Binary files
 * (images, PDFs) are refused honestly — no catalog model is vision-capable,
 * so there is nothing useful to do with them yet.
 */
export async function pickTextAttachment(): Promise<{ label: string; block: string } | null> {
  let res: unknown;
  try {
    res = await DocumentPicker.getDocumentAsync({
      type: ['text/*', 'application/json', 'application/javascript', 'application/xml'],
      copyToCacheDirectory: true,
    });
  } catch (e) {
    Alert.alert('Could not open the file picker', (e as Error).message);
    return null;
  }
  const picked = res as {
    canceled?: boolean;
    assets?: Array<{ uri?: unknown; name?: unknown; mimeType?: unknown; size?: unknown }>;
  };
  if (!picked || picked.canceled || !picked.assets?.length) return null;
  const asset = picked.assets[0]!;
  const uri = typeof asset.uri === 'string' ? asset.uri : '';
  const name =
    typeof asset.name === 'string' && asset.name ? asset.name : 'attached file';
  const size = typeof asset.size === 'number' ? asset.size : 0;
  if (!uri) {
    Alert.alert('Could not read that file', 'The picker returned no usable file URI.');
    return null;
  }
  if (size > MAX_ATTACHMENT_CHARS * 4) {
    Alert.alert(
      'File too large',
      `"${name}" is too big to fit in a small on-device model's context.`
    );
    return null;
  }
  const FS = tryRequire('expo-file-system/legacy') as {
    readAsStringAsync?: (uri: string) => Promise<string>;
  } | null;
  if (typeof FS?.readAsStringAsync !== 'function') {
    Alert.alert('Attachments unavailable', 'File reading is not available in this build.');
    return null;
  }
  try {
    const text = await FS.readAsStringAsync(uri);
    if (!text.trim()) {
      Alert.alert('Empty file', `"${name}" has no readable text.`);
      return null;
    }
    return buildAttachmentBlock(name, text);
  } catch {
    Alert.alert(
      'Could not read that file',
      `"${name}" doesn't look like readable text. Images and PDFs aren't supported — no catalog model can see them yet.`
    );
    return null;
  }
}
