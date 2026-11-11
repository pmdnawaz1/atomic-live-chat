/**
 * Send-tab-to-chat context building. The screen prefers the live page's
 * rendered DOM text (captured from the WebView, so JS-rendered content
 * survives) over a blind re-fetch of the URL's raw head, and tells the user
 * when neither is available instead of silently sending a URL-only block.
 */

/** Budget for page text attached to a chat context block. */
export const PAGE_CONTEXT_CHARS = 4000;

/**
 * JS injected into every page load: posts the rendered body's text back
 * through onMessage. Sliced in-page so a huge DOM never crosses the bridge
 * whole; must end in `true` for Android's injectedJavaScript.
 */
export const PAGE_TEXT_SCRIPT = `(function(){try{var t=document.body?document.body.innerText||'':'';window.ReactNativeWebView.postMessage(JSON.stringify({type:'page-text',url:location.href,text:t.slice(0,8000)}));}catch(e){}})();true;`;

export interface RenderedPageText {
  url: string;
  text: string;
}

/** Same-page comparison tolerant of trivial href differences (trailing slash). */
export function samePageUrl(a: string, b: string): boolean {
  const norm = (u: string) => (u.length > 9 && u.endsWith('/') ? u.slice(0, -1) : u);
  return norm(a) === norm(b);
}

/** Parses an onMessage payload; null for anything that isn't our page-text post. */
export function parsePageTextMessage(data: unknown): RenderedPageText | null {
  if (typeof data !== 'string') return null;
  try {
    const msg = JSON.parse(data) as { type?: unknown; url?: unknown; text?: unknown };
    if (msg.type !== 'page-text' || typeof msg.url !== 'string' || typeof msg.text !== 'string') {
      return null;
    }
    return { url: msg.url, text: msg.text };
  } catch {
    return null;
  }
}

export interface PageContextInput {
  label: string;
  url: string;
  /** Live DOM text for this URL, when captured; preferred over the re-fetch. */
  renderedText: string | null;
  /** fetchPageText fallback result, when the re-fetch succeeded. */
  fetchedText: string | null;
}

/**
 * Builds the pending-context block. `hasContent` is false exactly when the
 * block carries the URL alone — the caller then notifies the user instead of
 * firing the success haptic for content that never arrived.
 */
export function composePageContextBlock(input: PageContextInput): {
  label: string;
  block: string;
  hasContent: boolean;
} {
  const rendered = input.renderedText?.trim() ? input.renderedText.trim() : null;
  const fetched = input.fetchedText?.trim() ? input.fetchedText.trim() : null;
  const body = rendered ?? fetched;
  if (!body) {
    return {
      label: input.label,
      block: `Browser page reference — ${input.label} (${input.url})`,
      hasContent: false,
    };
  }
  const clipped = body.length > PAGE_CONTEXT_CHARS ? `${body.slice(0, PAGE_CONTEXT_CHARS)}…` : body;
  return {
    label: input.label,
    block: `Saved page context from browser — ${input.label} (${input.url}):\n${clipped}`,
    hasContent: true,
  };
}
