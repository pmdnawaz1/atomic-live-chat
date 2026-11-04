/**
 * Turns graded answers into a report a developer can act on: which checks
 * fail most often, which module owns each failure, the worst turns, and
 * ready-to-run eval cases for the failures (so a bad answer seen on the
 * phone becomes a permanent regression test).
 */
import { expectedIntents, gradeAnswer, inferExpect } from './answerChecks';
import { issueTarget } from './issues';
import type { ConversationTurn } from './types';
import type { AnalyzedTurn, IntentTag, QualityCheck, QualityExpect, QualityGrade } from './types';

export interface Finding {
  check: string;
  intent: IntentTag | null;
  count: number;
  area: string;
  file: string;
  fix: string;
  /** Up to three example questions that failed this check. */
  examples: string[];
}

export interface SuggestedCase {
  id: string;
  question: string;
  web: boolean;
  expect: QualityExpect;
  /** Where it came from. */
  source: string;
}

export interface QualityReport {
  threads: number;
  turns: number;
  /** Share of checks passed over every turn (0–1). */
  score: number;
  /** Per-intent pass rate. */
  intents: { intent: string; pass: number; total: number }[];
  findings: Finding[];
  /** Worst turns first. */
  worst: AnalyzedTurn[];
  suggestions: SuggestedCase[];
}

/** Grades one conversation turn with the default expectations. */
export function analyzeTurn(turn: ConversationTurn, expect?: QualityExpect): AnalyzedTurn {
  const context = turn.citations.map((c) => `${c.title} ${c.snippet}`).join('\n');
  const grade = gradeAnswer({
    question: turn.question,
    reply: turn.reply,
    context,
    citationCount: turn.citations.length,
    allowsExample: /mountain|everest/i.test(turn.question),
    web: turn.citations.length > 0,
    expect: expect ?? inferExpect(turn.question),
  });
  return { ...turn, grade };
}

/** Grades every turn of every thread. */
export function analyzeTurns(turns: ConversationTurn[]): AnalyzedTurn[] {
  return turns.map((t) => analyzeTurn(t));
}

/** File-name-safe id for a suggested case. */
function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'case'
  );
}

/**
 * Builds the report. `includeAlternates` keeps regenerated versions in the
 * statistics — they show the same question failing in several shapes.
 */
export function buildReport(
  turns: AnalyzedTurn[],
  opts: { includeAlternates?: boolean; maxSuggestions?: number } = {}
): QualityReport {
  const includeAlternates = opts.includeAlternates !== false;
  const maxSuggestions = opts.maxSuggestions ?? 12;
  const used = includeAlternates ? turns : turns.filter((t) => t.branch === 'active');

  const byCheck = new Map<string, { count: number; examples: string[] }>();
  const byIntent = new Map<string, { pass: number; total: number }>();
  let passed = 0;
  let total = 0;

  for (const turn of used) {
    for (const check of turn.grade.checks) {
      total += 1;
      if (check.pass) passed += 1;
      if (check.intent) {
        const bucket = byIntent.get(check.intent) ?? { pass: 0, total: 0 };
        bucket.total += 1;
        if (check.pass) bucket.pass += 1;
        byIntent.set(check.intent, bucket);
      }
      if (check.pass) continue;
      const entry = byCheck.get(check.name) ?? { count: 0, examples: [] };
      entry.count += 1;
      if (entry.examples.length < 3) {
        entry.examples.push(turn.question.slice(0, 120));
      }
      byCheck.set(check.name, entry);
    }
  }

  const findings: Finding[] = [...byCheck.entries()]
    .map(([check, entry]) => {
      const target = issueTarget(check);
      return {
        check,
        intent: null,
        count: entry.count,
        area: target.area,
        file: target.file,
        fix: target.fix,
        examples: entry.examples,
      };
    })
    .sort((a, b) => b.count - a.count);

  const worst = [...used].sort((a, b) => a.grade.score - b.grade.score).slice(0, 10);

  // Failed turns become eval cases: the question that produced a bad answer,
  // with the intents it missed as expectations.
  const suggestions: SuggestedCase[] = [];
  const seen = new Set<string>();
  for (const turn of [...used].sort((a, b) => a.grade.score - b.grade.score)) {
    if (suggestions.length >= maxSuggestions) break;
    const failed = turn.grade.failed;
    if (failed.length === 0) continue;
    const id = slug(turn.question);
    if (seen.has(id)) continue;
    seen.add(id);
    const intents = expectedIntents({
      intent: failed.map((c) => c.intent).filter((i): i is IntentTag => i !== null),
    });
    suggestions.push({
      id: `device-${id}`,
      question: turn.question,
      web: turn.citations.length > 0,
      expect: { intent: intents },
      source: `${turn.threadTitle} · turn ${turn.index}`,
    });
  }

  return {
    threads: new Set(used.map((t) => t.threadId)).size,
    turns: used.length,
    score: total ? passed / total : 0,
    intents: [...byIntent.entries()]
      .map(([intent, v]) => ({ intent, pass: v.pass, total: v.total }))
      .sort((a, b) => a.pass / a.total - b.pass / b.total),
    findings,
    worst,
    suggestions,
  };
}

/** The report as markdown — pasteable into an issue or a commit message. */
export function reportToMarkdown(report: QualityReport, title = 'Answer quality report'): string {
  const pct = (n: number): string => `${(n * 100).toFixed(0)}%`;
  const lines: string[] = [
    `# ${title}`,
    '',
    `${report.turns} turn(s) in ${report.threads} thread(s) · overall **${pct(report.score)}**`,
    '',
  ];
  if (report.intents.length > 0) {
    lines.push('## Intent coverage', '', '| intent | pass | checks |', '|---|---|---|');
    for (const i of report.intents) {
      lines.push(`| ${i.intent} | ${pct(i.pass / i.total)} | ${i.total} |`);
    }
    lines.push('');
  }
  if (report.findings.length > 0) {
    lines.push(
      '## What to fix',
      '',
      '| check | hits | where | what to change |',
      '|---|---|---|---|'
    );
    for (const f of report.findings) {
      lines.push(`| ${f.check} | ${f.count} | ${f.file} | ${f.fix} |`);
    }
    lines.push('');
  }
  if (report.worst.length > 0) {
    lines.push('## Worst turns', '');
    for (const t of report.worst) {
      lines.push(
        `### ${pct(t.grade.score)} — ${t.threadTitle} · turn ${t.index} (${t.branch})`,
        '',
        `**Q:** ${t.question.slice(0, 300)}`,
        '',
        '```',
        t.reply.slice(0, 800),
        '```',
        '',
        `Failed: ${t.grade.failed.map((c) => c.name).join(', ') || '—'}`,
        ''
      );
    }
  }
  if (report.suggestions.length > 0) {
    lines.push(
      '## Suggested eval cases',
      '',
      '```json',
      JSON.stringify(report.suggestions, null, 2),
      '```',
      ''
    );
  }
  return lines.join('\n');
}

/** The failed checks of a turn, as short labels. */
export function failedLabels(checks: QualityCheck[]): string[] {
  return checks.map((c) => c.name);
}
