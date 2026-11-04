import { beforeEach, describe, expect, it } from '@jest/globals';
import {
  PROBES,
  clearProbes,
  getProbeEvents,
  getProbeReport,
  probe,
  probeFail,
  probeReportToMarkdown,
  subscribeProbes,
} from './probes';

beforeEach(() => {
  clearProbes();
});

describe('probe registry', () => {
  it('has unique ids with area and label', () => {
    const ids = PROBES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(50);
    for (const p of PROBES) {
      expect(p.area.length).toBeGreaterThan(0);
      expect(p.label.length).toBeGreaterThan(0);
    }
  });
});

describe('probe()', () => {
  it('records ok and fail events', () => {
    probe('nav.chat');
    probeFail('sync.now', new Error('offline'));
    const events = getProbeEvents();
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ id: 'nav.chat', ok: true });
    expect(events[0]).toMatchObject({ id: 'sync.now', ok: false, detail: 'offline' });
  });

  it('caps the ring at 500 events', () => {
    for (let i = 0; i < 520; i++) probe('nav.chat');
    expect(getProbeEvents()).toHaveLength(500);
  });

  it('clips long details', () => {
    probe('nav.chat', true, 'x'.repeat(300));
    expect(getProbeEvents()[0]!.detail).toHaveLength(160);
  });

  it('survives throwing listeners', () => {
    const off = subscribeProbes(() => {
      throw new Error('listener bug');
    });
    probe('nav.chat');
    off();
    expect(getProbeEvents()).toHaveLength(1);
  });
});

describe('getProbeReport', () => {
  it('splits fired, failing, and never-fired probes', () => {
    probe('nav.chat');
    probe('nav.chat');
    probeFail('sync.now', 'timeout');
    const report = getProbeReport();
    expect(report.total).toBe(PROBES.length);
    expect(report.firedCount).toBe(2);
    expect(report.failedCount).toBe(1);
    expect(report.neverFired.map((p) => p.id)).not.toContain('nav.chat');
    expect(report.neverFired.length).toBe(PROBES.length - 2);
    const chat = report.statuses.find((s) => s.id === 'nav.chat')!;
    expect(chat).toMatchObject({ fired: 2, okCount: 2, failCount: 0 });
  });

  it('renders markdown with failing and never-fired sections', () => {
    probeFail('sync.now', 'timeout');
    const md = probeReportToMarkdown(getProbeReport());
    expect(md).toContain('## Failing');
    expect(md).toContain('`sync.now`');
    expect(md).toContain('## Never fired');
    expect(md).toContain('`nav.chat`');
    expect(md).toContain('## All probes');
  });
});
