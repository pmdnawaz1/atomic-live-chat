import { useEffect, useState } from 'react';

/**
 * Feature probes: one fire-and-forget call per user-facing functionality,
 * from screen mounts down to engine/sync/storage outcomes. Recorded in
 * memory (capped ring), mirrored to the device log as `[probe] …`, and
 * summarised by getProbeReport()/probeReportToMarkdown() for the Quality
 * Lab screen and the share sheet.
 *
 * Local-only: nothing here touches the network. The user explicitly shares
 * the report (or pastes logcat output) when they want a human to read it.
 *
 * Probes must never change behaviour: probe()/probeFail() never throw, and
 * every call site keeps working if logging were stripped out.
 */

export interface ProbeDef {
  id: string;
  area: string;
  label: string;
}

/**
 * The coverage contract: every entry must have at least one probe() call
 * site. Anything never fired during a manual pass is an unexercised
 * (possibly dead) path — see the "Never fired" report section.
 */
export const PROBES = [
  { id: 'nav.chat', area: 'nav', label: 'Chat screen opened' },
  { id: 'nav.models', area: 'nav', label: 'Models screen opened' },
  { id: 'nav.browser', area: 'nav', label: 'Browser screen opened' },
  { id: 'nav.settings', area: 'nav', label: 'Settings screen opened' },
  { id: 'nav.memory', area: 'nav', label: 'Memory screen opened' },
  { id: 'nav.auth', area: 'nav', label: 'Account screen opened' },
  { id: 'nav.onboarding', area: 'nav', label: 'Onboarding shown' },
  { id: 'nav.quality-lab', area: 'nav', label: 'Quality Lab opened' },
  { id: 'onboarding.complete', area: 'onboarding', label: 'Onboarding dismissed' },
  { id: 'chat.send', area: 'chat', label: 'Message sent' },
  { id: 'chat.stream-done', area: 'chat', label: 'Reply stream completed' },
  { id: 'chat.stop', area: 'chat', label: 'Generation stopped' },
  { id: 'chat.regenerate', area: 'chat', label: 'Reply regenerated' },
  { id: 'chat.version-nav', area: 'chat', label: 'Message version switched' },
  { id: 'chat.suggestion-pick', area: 'chat', label: 'Suggested prompt picked' },
  { id: 'chat.copy', area: 'chat', label: 'Message copied' },
  { id: 'chat.share-message', area: 'chat', label: 'Message shared as file' },
  { id: 'chat.canvas-open', area: 'chat', label: 'Code block opened in canvas' },
  { id: 'chat.reader-open', area: 'chat', label: 'Message opened in reader' },
  { id: 'chat.search-sheet', area: 'chat', label: 'Search-results sheet opened' },
  { id: 'chat.trace-view', area: 'chat', label: 'Turn trace viewed' },
  { id: 'chat.thread-settings', area: 'chat', label: 'Thread settings opened' },
  { id: 'chat.history-open', area: 'chat', label: 'Sidebar opened' },
  { id: 'chat.new-chat', area: 'chat', label: 'New chat started' },
  { id: 'chat.thread-switch', area: 'chat', label: 'Thread switched' },
  { id: 'chat.thread-delete', area: 'chat', label: 'Thread deleted' },
  { id: 'chat.delete-all', area: 'chat', label: 'All chats deleted' },
  { id: 'chat.compact', area: 'chat', label: 'History compaction run' },
  { id: 'models.activate', area: 'models', label: 'Model activated' },
  { id: 'models.weights-delete', area: 'models', label: 'Catalog weights deleted' },
  { id: 'models.gguf-import', area: 'models', label: 'GGUF file imported' },
  { id: 'models.gguf-migrated', area: 'models', label: 'Cached GGUF migrated' },
  { id: 'models.gguf-delete', area: 'models', label: 'GGUF file deleted' },
  { id: 'browser.tab-open', area: 'browser', label: 'Browser tab opened' },
  { id: 'browser.tab-close', area: 'browser', label: 'Browser tab closed' },
  { id: 'browser.navigate', area: 'browser', label: 'Browser navigated' },
  { id: 'browser.send-to-chat', area: 'browser', label: 'Page sent to chat' },
  { id: 'memory.writeback', area: 'memory', label: 'Memory write-back ran' },
  { id: 'memory.fact-save', area: 'memory', label: 'Fact saved' },
  { id: 'memory.fact-delete', area: 'memory', label: 'Fact deleted' },
  { id: 'memory.note-add', area: 'memory', label: 'Pinned note added' },
  { id: 'memory.note-delete', area: 'memory', label: 'Pinned note deleted' },
  { id: 'search.grounding', area: 'search', label: 'Web grounding ran' },
  { id: 'search.page-read', area: 'search', label: 'Page fetched for reading' },
  { id: 'settings.key-save', area: 'settings', label: 'Provider key saved' },
  { id: 'settings.key-clear', area: 'settings', label: 'Provider key cleared' },
  { id: 'settings.provider-change', area: 'settings', label: 'Search provider changed' },
  { id: 'settings.appearance', area: 'settings', label: 'Appearance changed' },
  { id: 'backup.export', area: 'backup', label: 'Backup exported' },
  { id: 'backup.import', area: 'backup', label: 'Backup imported' },
  { id: 'sync.now', area: 'sync', label: 'Sync push/pull ran' },
  { id: 'auth.register', area: 'sync', label: 'Account registered' },
  { id: 'auth.login', area: 'sync', label: 'Signed in' },
  { id: 'auth.logout', area: 'sync', label: 'Signed out' },
  { id: 'auth.password-change', area: 'sync', label: 'Password changed' },
  { id: 'sync.share-create', area: 'sync', label: 'Share link created' },
  { id: 'sync.share-revoke', area: 'sync', label: 'Share link revoked' },
  { id: 'sync.share-import', area: 'sync', label: 'Shared chat imported' },
  { id: 'account.delete', area: 'sync', label: 'Account deleted everywhere' },
  { id: 'llm.engine-ready', area: 'llm', label: 'Built-in engine ready' },
  { id: 'llm.engine-error', area: 'llm', label: 'Built-in engine failed' },
  { id: 'llm.gguf-ready', area: 'llm', label: 'GGUF engine ready' },
  { id: 'llm.gguf-error', area: 'llm', label: 'GGUF engine failed' },
  { id: 'notify.sent', area: 'notify', label: 'Notification attempted' },
  { id: 'attach.pick', area: 'attach', label: 'Attachment picked' },
  { id: 'export.thread', area: 'export', label: 'Thread exported' },
  { id: 'export.message', area: 'export', label: 'Message exported' },
  { id: 'storage.ready', area: 'storage', label: 'Encrypted store ready' },
] as const satisfies readonly ProbeDef[];

export type ProbeId = (typeof PROBES)[number]['id'];

export interface ProbeEvent {
  seq: number;
  id: ProbeId;
  at: number;
  ok: boolean;
  detail?: string;
}

const MAX_PROBE_EVENTS = 500;
const MAX_DETAIL_CHARS = 160;

let seq = 0;
const events: ProbeEvent[] = [];

export type ProbeListener = () => void;
const listeners = new Set<ProbeListener>();

function notify(): void {
  for (const cb of [...listeners]) {
    try {
      cb();
    } catch {
      // Listener bugs must never break probing for everyone else.
    }
  }
}

export function subscribeProbes(cb: ProbeListener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function clip(detail: string | undefined): string | undefined {
  if (!detail) return undefined;
  return detail.length > MAX_DETAIL_CHARS ? detail.slice(0, MAX_DETAIL_CHARS) : detail;
}

export function probe(id: ProbeId, ok = true, detail?: string): void {
  try {
    seq += 1;
    events.unshift({ seq, id, at: Date.now(), ok, detail: clip(detail) });
    if (events.length > MAX_PROBE_EVENTS) events.pop();
    console.info(`[probe] ${id} ok=${ok ? 1 : 0}${detail ? ` ${clip(detail)}` : ''}`);
    notify();
  } catch {
    // Probing must never break the app it observes.
  }
}

export function probeFail(id: ProbeId, err: unknown): void {
  probe(id, false, err instanceof Error ? err.message : String(err));
}

export function getProbeEvents(): ProbeEvent[] {
  return [...events];
}

export function clearProbes(): void {
  events.length = 0;
  notify();
}

export interface ProbeStatus {
  id: ProbeId;
  area: string;
  label: string;
  fired: number;
  okCount: number;
  failCount: number;
  lastAt: number | null;
  lastOk: boolean | null;
  lastDetail?: string;
}

export interface ProbeReport {
  generatedAt: number;
  total: number;
  firedCount: number;
  failedCount: number;
  neverFired: ProbeDef[];
  statuses: ProbeStatus[];
  recentFailures: ProbeEvent[];
}

export function getProbeReport(): ProbeReport {
  const byId = new Map<string, ProbeEvent[]>();
  for (const e of events) {
    const list = byId.get(e.id) ?? [];
    list.push(e);
    byId.set(e.id, list);
  }
  const statuses: ProbeStatus[] = PROBES.map((def) => {
    const list = byId.get(def.id) ?? [];
    const latest = list[0] ?? null;
    return {
      id: def.id,
      area: def.area,
      label: def.label,
      fired: list.length,
      okCount: list.filter((e) => e.ok).length,
      failCount: list.filter((e) => !e.ok).length,
      lastAt: latest?.at ?? null,
      lastOk: latest?.ok ?? null,
      lastDetail: latest?.detail,
    };
  });
  return {
    generatedAt: Date.now(),
    total: PROBES.length,
    firedCount: statuses.filter((s) => s.fired > 0).length,
    failedCount: statuses.filter((s) => s.failCount > 0).length,
    neverFired: PROBES.filter((d) => !byId.get(d.id)?.length).map((d) => ({ ...d })),
    statuses,
    recentFailures: events.filter((e) => !e.ok).slice(0, 10),
  };
}

export function probeReportToMarkdown(report: ProbeReport): string {
  const lines: string[] = [
    '# Probe report (device)',
    '',
    `Generated: ${new Date(report.generatedAt).toLocaleString()}. ` +
      `Fired ${report.firedCount}/${report.total} · ${report.failedCount} failing · ` +
      `${report.neverFired.length} never fired.`,
    '',
  ];
  const failing = report.statuses.filter((s) => s.failCount > 0);
  lines.push('## Failing');
  if (failing.length === 0) {
    lines.push('None — every fired probe last reported OK.');
  }
  for (const s of failing) {
    lines.push(
      `- \`${s.id}\` (${s.area}): ${s.failCount} failure(s)` +
        `${s.lastDetail ? ` — last detail: ${s.lastDetail}` : ''}`
    );
  }
  lines.push('', '## Never fired (unexercised — dead-code candidates)');
  if (report.neverFired.length === 0) {
    lines.push('None — every probe fired at least once.');
  }
  let area = '';
  for (const d of report.neverFired) {
    if (d.area !== area) {
      area = d.area;
      lines.push(`### ${area}`);
    }
    lines.push(`- \`${d.id}\` — ${d.label}`);
  }
  lines.push('', '## All probes');
  for (const s of report.statuses) {
    const state = s.fired === 0 ? 'never' : `${s.fired}×, last ${s.lastOk ? 'OK' : 'FAIL'}`;
    lines.push(`- \`${s.id}\` [${s.area}] ${state}`);
  }
  lines.push('');
  return lines.join('\n');
}

/** Reactive probe report: re-renders on every probe event. */
export function useProbes(): ProbeReport {
  const [report, setReport] = useState<ProbeReport>(() => getProbeReport());
  useEffect(() => subscribeProbes(() => setReport(getProbeReport())), []);
  return report;
}
