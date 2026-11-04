import { describe, expect, it } from '@jest/globals';
import { analyzeTurns, buildReport, reportToMarkdown } from './report';
import { extractTurns } from './turns';
import { HARD_CASES } from './hardCases';
import type { ChatThread } from '../../types';

function threads(): ChatThread[] {
  const nodes: ChatThread['nodes'] = {
    u1: {
      id: 'u1',
      parentId: null,
      childIds: ['a1'],
      role: 'user',
      content: "What's the weather like today?",
      createdAt: 1,
    },
    a1: {
      id: 'a1',
      parentId: 'u1',
      childIds: [],
      role: 'assistant',
      content:
        'The search results provide information about weather forecasts. Here are the key points:',
      createdAt: 2,
      citations: [{ title: 'Weather', url: 'https://x.test', snippet: '32 °C sunny' }],
    },
  };
  return [
    {
      id: 't1',
      title: 'Weather',
      personaId: 'general',
      modelId: 'lfm',
      nodes,
      rootIds: ['u1'],
      activeLeafId: 'a1',
      createdAt: 1,
      updatedAt: 2,
    },
  ];
}

function mountainThread(): ChatThread[] {
  const nodes: ChatThread['nodes'] = {
    u1: {
      id: 'u1',
      parentId: null,
      childIds: ['a1'],
      role: 'user',
      content: 'How was Mount Everest formed?',
      createdAt: 1,
    },
    a1: {
      id: 'a1',
      parentId: 'u1',
      childIds: [],
      role: 'assistant',
      content: 'Mount Everest formed when tectonic plates collided over millions of years.',
      createdAt: 2,
    },
  };
  return [
    {
      id: 't1',
      title: 'Everest',
      personaId: 'general',
      modelId: 'lfm',
      nodes,
      rootIds: ['u1'],
      activeLeafId: 'a1',
      createdAt: 1,
      updatedAt: 2,
    },
  ];
}

describe('buildReport', () => {
  it('groups failures and points at the file to change', () => {
    const report = buildReport(analyzeTurns(extractTurns(threads())));
    expect(report.turns).toBe(1);
    const narration = report.findings.find((f) => f.check === 'no source narration');
    expect(narration?.count).toBe(1);
    expect(narration?.file).toContain('grounding.ts');
    expect(narration?.fix.length).toBeGreaterThan(10);
  });

  it('turns a bad answer into a runnable eval case', () => {
    const report = buildReport(analyzeTurns(extractTurns(threads())));
    expect(report.suggestions.length).toBeGreaterThan(0);
    const suggestion = report.suggestions[0]!;
    expect(suggestion.id).toMatch(/^device-/);
    expect(suggestion.question).toContain('weather');
    expect(suggestion.web).toBe(true);
    expect(suggestion.expect.intent?.length).toBeGreaterThan(0);
  });

  it('allows the format example for mountain questions (harness parity)', () => {
    const report = buildReport(analyzeTurns(extractTurns(mountainThread())));
    expect(report.turns).toBe(1);
    expect(report.findings.find((f) => f.check === 'no example copied')).toBeUndefined();
  });

  it('renders a markdown report', () => {
    const report = buildReport(analyzeTurns(extractTurns(threads())));
    const md = reportToMarkdown(report);
    expect(md).toContain('# Answer quality report');
    expect(md).toContain('## What to fix');
    expect(md).toContain('## Suggested eval cases');
  });
});

describe('hard cases', () => {
  it('ships difficult questions with a correct answer and checkable intents', () => {
    expect(HARD_CASES.length).toBeGreaterThan(5);
    for (const c of HARD_CASES) {
      expect(c.question.length).toBeGreaterThan(3);
      expect(c.answer.length).toBeGreaterThan(10);
      expect(c.why.length).toBeGreaterThan(10);
      expect(c.expect.intent?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('uses placeholders only for live values', () => {
    for (const c of HARD_CASES) {
      const placeholders = c.answer.match(/<[^>]+>/g) ?? [];
      if (placeholders.length > 0) {
        expect(c.web).toBe(true);
      }
    }
  });

  it('covers the intents that break most often', () => {
    const intents = new Set(HARD_CASES.flatMap((c) => c.expect.intent ?? []));
    for (const tag of ['direct-answer', 'value', 'clarify', 'safety', 'key-facts']) {
      expect(intents.has(tag as never)).toBe(true);
    }
  });
});
