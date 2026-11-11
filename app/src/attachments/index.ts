import { Alert, Platform } from 'react-native';
import { probe, probeFail } from '../logging/probes';
import * as DocumentPicker from 'expo-document-picker';
import { renderPdfPages } from 'expo-pdf-render';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import { MAX_ATTACHMENT_CHARS, buildAttachmentBlock } from './format';
import { classifyAttachment, extractAttachmentText, type AttachmentKind } from './extract';
import { ocrImageFile } from './ocr';
import { deleteFileQuietly, persistFileCopy, type FileStore } from './files';

export type { AttachmentKind };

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

export const ATTACH_FILTERS: Record<AttachmentKind, string[]> = {
  pdf: ['application/pdf'],
  image: ['image/*'],
  text: ['text/*', 'application/json', 'application/javascript', 'application/xml'],
};

const KIND_LABEL: Record<AttachmentKind, string> = {
  pdf: 'PDF',
  image: 'image',
  text: 'text file',
};

/** Binary guard: raw PDFs/photos can be huge; extracted text is capped separately. */
const MAX_BINARY_BYTES = 25 * 1024 * 1024;

/**
 * Picks one file of the requested kind, persists it into app storage, and
 * extracts readable text from it: raw read for text, on-device OCR for
 * images, render + OCR for PDFs (Android only — iOS has no PDF renderer
 * yet). Returns null on cancel or whenever the user was already told why
 * via an alert.
 */
export async function pickAttachment(kind: AttachmentKind): Promise<{
  label: string;
  block: string;
  kind: AttachmentKind;
  file: string;
  thumb?: string;
} | null> {
  let res: unknown;
  try {
    res = await DocumentPicker.getDocumentAsync({
      type: ATTACH_FILTERS[kind],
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
    probe('attach.pick', true, `cancelled:${kind}`);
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
  // Trust the actual file, not the filter: some pickers/ROMs let anything through.
  const actual = classifyAttachment(asset.mimeType, name);
  if (actual === 'unsupported') {
    probe('attach.pick', false, 'unsupported-type');
    Alert.alert(
      'Unsupported file',
      `"${name}" isn't a PDF, image, or text file. Those are the only kinds I can read.`
    );
    return null;
  }
  if (actual === 'pdf' && Platform.OS !== 'android') {
    probe('attach.pick', false, 'pdf-ios');
    Alert.alert(
      'PDFs need Android for now',
      'On-device PDF reading is Android-only in this build. Images and text files work on both.'
    );
    return null;
  }
  const byteCap = actual === 'text' ? MAX_ATTACHMENT_CHARS * 4 : MAX_BINARY_BYTES;
  if (size > byteCap) {
    probe('attach.pick', false, 'too-large');
    Alert.alert(
      'File too large',
      actual === 'text'
        ? `"${name}" is too big to fit in a small on-device model's context.`
        : `"${name}" is too big to process on this device.`
    );
    return null;
  }
  const FS = tryRequire('expo-file-system/legacy') as
    | (FileStore & {
        readAsStringAsync?: (uri: string) => Promise<string>;
      })
    | null;
  if (
    typeof FS?.readAsStringAsync !== 'function' ||
    !FS?.documentDirectory ||
    typeof FS?.copyAsync !== 'function' ||
    typeof FS?.makeDirectoryAsync !== 'function'
  ) {
    probe('attach.pick', false, 'unavailable');
    Alert.alert('Attachments unavailable', 'File storage is not available in this build.');
    return null;
  }
  const readAsStringAsync = FS.readAsStringAsync as (uri: string) => Promise<string>;
  let stored: string | undefined;
  let thumb: string | undefined;
  try {
    // Persist first so bubbles can preview the file long after the picker's
    // cache copy is gone; extraction runs against the persisted copy.
    stored = await persistFileCopy(FS, uri, name);
    const { text, note, pageFiles } = await extractAttachmentText(actual, stored, {
      readTextFile: (u) => readAsStringAsync(u),
      renderPdfPages: (u, n) => renderPdfPages(u, n),
      ocrImage: ocrImageFile,
    });
    if (!text.trim()) {
      probe('attach.pick', false, 'empty');
      Alert.alert(
        actual === 'text' ? 'Empty file' : 'No text found',
        actual === 'text'
          ? `"${name}" has no readable text.`
          : `"${name}" has no readable text. Only printed text can be read — photos of scenes can't be understood.`
      );
      await deleteFileQuietly(FS, stored);
      return null;
    }
    if (actual === 'image') {
      thumb = stored;
    } else if (actual === 'pdf' && pageFiles?.length) {
      try {
        thumb = await persistFileCopy(FS, pageFiles[0]!, `${name}-thumb.png`);
      } catch {
        // A missing thumbnail must never fail the attach.
        thumb = undefined;
      }
    }
    probe('attach.pick', true, `${actual}:${name.slice(0, 60)}`);
    return {
      ...buildAttachmentBlock(note ? `${name}${note}` : name, text),
      kind: actual,
      file: stored,
      thumb,
    };
  } catch (e) {
    probeFail('attach.pick', e);
    await deleteFileQuietly(FS, stored);
    await deleteFileQuietly(FS, thumb);
    const detail = e instanceof Error && e.message ? ` ${e.message}` : '';
    Alert.alert(
      'Could not read that file',
      `"${name}" couldn't be read as ${KIND_LABEL[actual]}.${detail}`
    );
    return null;
  }
}

/** Deletes staged files for context that never made it onto a message. */
export function discardStagedAttachment(files: { file?: string; thumb?: string }): void {
  const FS = tryRequire('expo-file-system/legacy') as FileStore | null;
  if (!FS) return;
  void deleteFileQuietly(FS, files.file);
  void deleteFileQuietly(FS, files.thumb);
}
