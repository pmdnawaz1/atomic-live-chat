/**
 * Attachment text extraction: routing by file kind with injected native
 * dependencies, so the whole pipeline unit-tests without a device.
 *
 * - text: read raw
 * - image: on-device ML Kit OCR
 * - pdf: render pages to PNG (Android PdfRenderer module) + OCR each page
 */
export type AttachmentKind = 'pdf' | 'image' | 'text';

/** Only the first pages of a PDF are read — OCR is slow and context is small. */
export const MAX_PDF_PAGES = 8;

export interface ExtractDeps {
  readTextFile(uri: string): Promise<string>;
  renderPdfPages(uri: string, maxPages: number): Promise<{ pages: string[]; totalPages: number }>;
  ocrImage(uri: string): Promise<string>;
}

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'heic', 'heif'];
const TEXT_EXTS = [
  'txt',
  'md',
  'markdown',
  'json',
  'js',
  'ts',
  'tsx',
  'xml',
  'csv',
  'log',
  'yaml',
  'yml',
];

export function classifyAttachment(
  mimeType: unknown,
  name: string
): AttachmentKind | 'unsupported' {
  const mime = typeof mimeType === 'string' ? mimeType.toLowerCase() : '';
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('image/')) return 'image';
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/javascript' ||
    mime === 'application/xml'
  ) {
    return 'text';
  }
  // Extension fallback: some pickers/ROMs report no (or generic) mime type.
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pdf') return 'pdf';
  if (IMAGE_EXTS.includes(ext)) return 'image';
  if (TEXT_EXTS.includes(ext)) return 'text';
  return 'unsupported';
}

export async function extractAttachmentText(
  kind: AttachmentKind,
  uri: string,
  deps: ExtractDeps
): Promise<{ text: string; note?: string; pageFiles?: string[] }> {
  if (kind === 'text') {
    return { text: await deps.readTextFile(uri) };
  }
  if (kind === 'image') {
    return { text: await deps.ocrImage(uri) };
  }
  const { pages, totalPages } = await deps.renderPdfPages(uri, MAX_PDF_PAGES);
  const chunks: string[] = [];
  for (let i = 0; i < pages.length; i++) {
    const pageText = (await deps.ocrImage(pages[i]!)).trim();
    if (pageText) chunks.push(`--- page ${i + 1} ---\n${pageText}`);
  }
  const note =
    totalPages > pages.length ? ` (first ${pages.length} of ${totalPages} pages)` : undefined;
  // Rendered pages double as the bubble thumbnail source (first page).
  return { text: chunks.join('\n\n'), note, pageFiles: pages };
}
