/** Attachments ride the normal pending-context path, so no model changes. */
export const MAX_ATTACHMENT_CHARS = 8000;

/** Pure: formats picked text as a context block, truncating oversized files. */
export function buildAttachmentBlock(name: string, text: string): { label: string; block: string } {
  const trimmed = text.trim();
  const truncated = trimmed.length > MAX_ATTACHMENT_CHARS;
  const body = truncated ? `${trimmed.slice(0, MAX_ATTACHMENT_CHARS)}\n…[truncated]` : trimmed;
  return {
    label: name,
    block: `Attached file for context — ${name}:\n${body}`,
  };
}
