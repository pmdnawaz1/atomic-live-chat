import TextRecognition from '@react-native-ml-kit/text-recognition';
import { ensureFileUri } from './files';

/**
 * On-device OCR with ML Kit (bundled models — fully offline, no Play
 * Services account needed). Returns trimmed text, possibly empty when the
 * image holds no readable text.
 */
export async function ocrImageFile(uri: string): Promise<string> {
  const res = await TextRecognition.recognize(ensureFileUri(uri));
  return (res?.text ?? '').trim();
}
