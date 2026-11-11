import { requireNativeModule } from 'expo-modules-core';

const NativePdfRender = requireNativeModule('ExpoPdfRender');

/**
 * Renders up to `maxPages` PDF pages to PNG files. Android only — the
 * module has no iOS implementation (PDFKit seam left for later).
 */
export async function renderPdfPages(uri, maxPages = 8, scale = 2.0) {
  const res = await NativePdfRender.renderPages(uri, maxPages, scale);
  return {
    pages: Array.isArray(res?.pages) ? res.pages : [],
    totalPages: typeof res?.totalPages === 'number' ? res.totalPages : 0,
  };
}
