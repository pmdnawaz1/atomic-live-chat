/**
 * Pure browser tab state + URL helpers, kept here (not in the screen) so the
 * tab lifecycle is unit-testable without a WebView.
 */

export interface Tab {
  id: string;
  url: string;
}

/** Collision-free tab id: timestamp plus randomness, never derived from the URL. */
export function newTabId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return 'https://duckduckgo.com/';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(trimmed)) return `https://${trimmed}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`;
}

export function shortLabel(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return host || 'New tab';
  } catch {
    return 'New tab';
  }
}

/** The tab the UI is showing; a null/unknown activeId falls back to the first. */
export function resolveActiveTab(tabs: Tab[], activeId: string | null): Tab {
  return tabs.find((t) => t.id === activeId) ?? tabs[0]!;
}

/**
 * Deep-link / send-to-browser handling: reuses the active tab when it is
 * still pristine (showing home), else opens a fresh tab. The fresh id is
 * random — deriving it from the tab count plus the URL collided whenever the
 * same URL was opened twice, breaking tab keys and activation.
 */
export function applyIncomingUrl(
  tabs: Tab[],
  activeId: string | null,
  incomingUrl: string,
  homeUrl: string
): { tabs: Tab[]; activeId: string | null; addressInput: string } {
  const active = resolveActiveTab(tabs, activeId);
  if (active.url === homeUrl) {
    return {
      tabs: tabs.map((t) => (t.id === active.id ? { ...t, url: incomingUrl } : t)),
      activeId,
      addressInput: incomingUrl,
    };
  }
  const tab = { id: newTabId(), url: incomingUrl };
  return { tabs: [...tabs, tab], activeId: tab.id, addressInput: incomingUrl };
}

/**
 * Pure close-tab transition. Closing the last tab yields a fresh home tab
 * with `didReset` set, so the caller resets the address bar and nav flags
 * instead of leaving them pointed at the closed page. Never mutates or calls
 * setters — the old version called setActiveId inside the setTabs updater,
 * which breaks under double-invoke and desyncs the active tab.
 */
export function closeTabState(
  tabs: Tab[],
  activeId: string | null,
  id: string,
  homeUrl: string
): { tabs: Tab[]; activeId: string; didReset: boolean } {
  if (tabs.length <= 1) {
    const fresh = { id: newTabId(), url: homeUrl };
    return { tabs: [fresh], activeId: fresh.id, didReset: true };
  }
  const next = tabs.filter((t) => t.id !== id);
  const effective = activeId ?? tabs[0]!.id;
  const candidate = id === effective ? next[next.length - 1]!.id : effective;
  const resolved = next.some((t) => t.id === candidate) ? candidate : next[next.length - 1]!.id;
  return { tabs: next, activeId: resolved, didReset: false };
}
