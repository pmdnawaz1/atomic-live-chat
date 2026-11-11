export function renderPdfPages(
  uri: string,
  maxPages?: number,
  scale?: number
): Promise<{ pages: string[]; totalPages: number }>;
