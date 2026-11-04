import { Alert } from 'react-native';
import { probe, probeFail } from '../logging/probes';
import * as DocumentPicker from 'expo-document-picker';
import { MAX_ATTACHMENT_CHARS, buildAttachmentBlock } from './format';
import * as FileSystemLegacy from 'expo-file-system/legacy';

// Metro never defines a global `require` (only `__r`, keyed by numeric
// module id), so the old `globalThis.require(name)` lookup always returned
// null and every caller fell back to "unavailable". Import statically instead;
// callers keep their null checks as defensive fallbacks.
const MODULES: Record<string, unknown> = {
  'expo-file-system/legacy': FileSystemLegacy,
};

function tryRequire(id: string): unknown {
  return MODULES[id] ?? null;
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
    probeFail('attach.pick', e);
    Alert.alert('Could not open the file picker', (e as Error).message);
    return null;
  }
  const picked = res as {
    canceled?: boolean;
    assets?: { uri?: unknown; name?: unknown; mimeType?: unknown; size?: unknown }[];
  };
  if (!picked || picked.canceled || !picked.assets?.length) {
    probe('attach.pick', true, 'cancelled');
    return null;
  }
  const asset = picked.assets[0]!;
  const uri = typeof asset.uri === 'string' ? asset.uri : '';
  const name = typeof asset.name === 'string' && asset.name ? asset.name : 'attached file';
  const size = typeof asset.size === 'number' ? asset.size : 0;
  if (!uri) {
    probe('attach.pick', false, 'no-uri');
    Alert.alert('Could not read that file', 'The picker returned no usable file URI.');
    return null;
  }
  if (size > MAX_ATTACHMENT_CHARS * 4) {
    probe('attach.pick', false, 'too-large');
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
    probe('attach.pick', false, 'unavailable');
    Alert.alert('Attachments unavailable', 'File reading is not available in this build.');
    return null;
  }
  try {
    const text = await FS.readAsStringAsync(uri);
    if (!text.trim()) {
      probe('attach.pick', false, 'empty');
      Alert.alert('Empty file', `"${name}" has no readable text.`);
      return null;
    }
    probe('attach.pick', true, name.slice(0, 60));
    return buildAttachmentBlock(name, text);
  } catch (e) {
    probeFail('attach.pick', e);
    Alert.alert(
      'Could not read that file',
      `"${name}" doesn't look like readable text. Images and PDFs aren't supported — no catalog model can see them yet.`
    );
    return null;
  }
}
