#!/usr/bin/env node
/**
 * Response-quality eval for the on-device assistant.
 *
 * Runs every case in cases.json through the app's REAL pipeline — persona
 * system prompt, live web grounding (search + scrape + passage ranking),
 * prompt composition, post-processing — against the same model family the
 * phone runs (LFM2.5-1.2B, via a local llama.cpp server), then grades each
 * reply with deterministic checks and writes a report.
 *
 *   node scripts/eval/run.mjs                 # all cases, cached web fixtures
 *   node scripts/eval/run.mjs --refresh       # re-search the web, update fixtures
 *   node scripts/eval/run.mjs --only gold     # cases whose id contains "gold"
 *   node scripts/eval/run.mjs --only mem-     # memory probe cases only
 *   node scripts/eval/run.mjs --temp 0.8      # override sampling temperature
 *   node scripts/eval/run.mjs --runs 3        # repeat each case (sampling noise)
 *   node scripts/eval/run.mjs --no-hard       # skip the hard-question bench
 *   node scripts/eval/run.mjs --cases file.json  # run a case file (e.g. one the
 *                                                  # Quality Lab exported from a phone)
 *
 * The hard-question bench (src/dev/quality/hardCases.ts) is appended to the
 * shipped cases and reported separately, and every answer is graded by the
 * app's own checks (src/dev/quality/answerChecks.ts) — the same ones the
 * phone's Quality Lab runs.
 *
 * Needs a llama.cpp server (OpenAI API) on LLM_URL, default
 * http://127.0.0.1:8090 — see scripts/eval/README.md.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..', '..');
const BUILD = path.join(HERE, '.build');
const FIXTURES = path.join(HERE, 'fixtures');
const REPORTS = path.join(HERE, 'reports');
const LLM_URL = process.env.LLM_URL ?? 'http://127.0.0.1:8090';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

// ---------------------------------------------------------------------------
// 1. Compile the app modules the pipeline needs (plain tsc → CommonJS).
// ---------------------------------------------------------------------------
function buildAppModules() {
  fs.rmSync(BUILD, { recursive: true, force: true });
  const entries = [
    'src/search/grounding.ts',
    'src/personas/index.ts',
    'src/llm/sanitize.ts',
    'src/llm/generation.ts',
    'src/memory/pipeline.ts',
    'src/memory/context.ts',
    'src/memory/embed.ts',
    'src/memory/store.ts',
    'src/memory/__testutil__/betterSqlite3Driver.ts',
    'src/dev/quality/answerChecks.ts',
    'src/dev/quality/hardCases.ts',
    'src/dev/quality/report.ts',
    'src/dev/quality/turns.ts',
  ];
  try {
    execFileSync(
      process.execPath,
      [
        path.join(APP, 'node_modules/typescript/bin/tsc'),
        '--ignoreConfig',
        ...entries.map((e) => path.join(APP, e)),
        '--outDir',
        BUILD,
        '--rootDir',
        path.join(APP, 'src'),
        '--module',
        'commonjs',
        '--target',
        'es2022',
        '--jsx',
        'react-jsx',
        '--skipLibCheck',
        '--esModuleInterop',
        '--types',
        'node',
      ],
      { cwd: APP, stdio: 'pipe' }
    );
  } catch {
    // tsc exits non-zero on type errors in files we don't execute (RN/JSX
    // types); emission still happens. Missing outputs are caught below.
  }
  const req = createRequire(import.meta.url);
  const load = (rel) => req(path.join(BUILD, rel));
  return {
    grounding: load('search/grounding.js'),
    personas: load('personas/index.js'),
    sanitize: load('llm/sanitize.js'),
    generation: load('llm/generation.js'),
    memPipeline: load('memory/pipeline.js'),
    memContext: load('memory/context.js'),
    memEmbed: load('memory/embed.js'),
    memStore: load('memory/store.js'),
    memTest: load('memory/__testutil__/betterSqlite3Driver.js'),
    checks: load('dev/quality/answerChecks.js'),
    hardCases: load('dev/quality/hardCases.js'),
  };
}

// ---------------------------------------------------------------------------
// 2. Grounding with fixtures (so runs are comparable; --refresh to update).
// ---------------------------------------------------------------------------
async function groundingFor(c, grounding) {
  const file = path.join(FIXTURES, `${c.id}.json`);
  if (!flag('refresh') && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const t = Date.now();
  const g = await grounding.buildGroundingContext(c.question, 'duckduckgo', undefined, 4, 2400);
  const fixture = {
    question: c.question,
    fetchedAt: new Date().toISOString(),
    searchMs: Date.now() - t,
    results: g.results,
    contextBlock: g.contextBlock,
  };
  fs.mkdirSync(FIXTURES, { recursive: true });
  // Trailing newline: the fixtures are tracked, and prettier's JSON check
  // expects one (CI gate).
  fs.writeFileSync(file, `${JSON.stringify(fixture, null, 2)}\n`);
  return fixture;
}

// ---------------------------------------------------------------------------
// 2b. Memory probe setup: seed a fresh in-memory DB through the real
// write-back path, then plan the probe turn exactly like AssistantSession.
// ---------------------------------------------------------------------------
async function memoryFor(c, mods) {
  const m = c.memory;
  const db = new mods.memStore.MemoryDb(mods.memTest.openTestDriver());
  db.init();
  const embedder = mods.memEmbed.createEmbedder();
  const sessionId = `eval-${c.id}`;
  const base = 1_700_000_000_000;
  let i = 0;
  const seedTurn = (userText, assistantText) =>
    mods.memPipeline.writeBackTurn({
      db,
      embedder,
      sessionId,
      userText,
      assistantText,
      now: base + i++ * 1000,
    });
  if (m.seedFirst) await seedTurn(m.seedFirst.user, m.seedFirst.assistant);
  for (let n = 1; n <= (m.fillerTurns ?? 0); n++) {
    await seedTurn(
      m.fillerUser.replace('{n}', String(n)),
      m.fillerAssistant.replace('{n}', String(n))
    );
  }
  for (const t of m.seed ?? []) await seedTurn(t.user, t.assistant);
  const plan = await mods.memPipeline.planTurn({
    text: c.question,
    history: [],
    db,
    embedder,
    sessionId,
  });
  db.close();
  return { plan, pinned: m.pinned ?? [] };
}

// ---------------------------------------------------------------------------
// 3. Model call (llama.cpp OpenAI-compatible server).
// ---------------------------------------------------------------------------
async function chat(system, user, temperature, maxTokens) {
  const t = Date.now();
  const res = await fetch(`${LLM_URL}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature,
      max_tokens: maxTokens,
    }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return {
    text: data.choices?.[0]?.message?.content ?? '',
    ms: Date.now() - t,
    promptTokens: data.usage?.prompt_tokens,
    completionTokens: data.usage?.completion_tokens,
  };
}

// ---------------------------------------------------------------------------
// 4. Grading — deterministic checks, each with a reason when it fails.
// ---------------------------------------------------------------------------
// The check implementations live in the app (src/dev/quality/answerChecks.ts)
// so the harness and the phone's Quality Lab grade answers identically.
let gradeAnswer = () => ({ score: 0, checks: [], failed: [], intents: {} });

function grade(c, reply, context, mem, sourceCount = 0) {
  const recalled = mem
    ? (mem.pinned.length ?? 0) + (mem.plan.facts.length ?? 0) + (mem.plan.memories.length ?? 0)
    : undefined;
  return gradeAnswer({
    question: c.question,
    reply,
    context,
    citationCount: sourceCount,
    web: !!c.web,
    expect: c.expect,
    recalled,
    allowsExample: /mountain|everest/i.test(c.question),
  });
}

// ---------------------------------------------------------------------------
// 5. Run.
// ---------------------------------------------------------------------------
async function main() {
  const mods = buildAppModules();
  gradeAnswer = mods.checks.gradeAnswer;
  const { composePrompt } = mods.grounding;
  const { sanitizeModelText } = mods.sanitize;
  const postProcess = mods.sanitize.cleanAssistantReply ?? sanitizeModelText;
  const defaultTemp = mods.generation.CHAT_TEMPERATURE;
  const maxTokens = mods.generation.CHAT_MAX_NEW_TOKENS;
  const runs = Number(opt('runs') ?? 1);

  // Case file: the shipped cases, the hard-question bench from the app, or
  // a file the Quality Lab exported from a device.
  const casesFile = opt('cases');
  let cases = casesFile
    ? JSON.parse(fs.readFileSync(path.resolve(APP, casesFile), 'utf8'))
    : JSON.parse(fs.readFileSync(path.join(HERE, 'cases.json'), 'utf8'));
  if (!flag('no-hard')) {
    const hard = mods.hardCases.HARD_CASES.map((c) => ({
      ...c,
      memory: c.memory ? { ...c.memory, seed: c.memory.seed } : undefined,
    }));
    cases = [...cases, ...hard];
  }
  if (opt('only')) cases = cases.filter((c) => c.id.includes(opt('only')));

  try {
    await fetch(`${LLM_URL}/health`);
  } catch {
    console.error(`No LLM server at ${LLM_URL}. See scripts/eval/README.md.`);
    process.exit(2);
  }

  const rows = [];
  for (const c of cases) {
    const persona = mods.personas.PERSONAS[c.persona ?? 'general'];
    const temperature = opt('temp') ? Number(opt('temp')) : (c.temp ?? defaultTemp);
    const fixture = c.web ? await groundingFor(c, mods.grounding) : null;
    const mem = c.memory ? await memoryFor(c, mods) : null;
    // Same assembly as AssistantSession: plan → budget → compose.
    const ctx = mem
      ? mods.memContext.buildContext({
          contextTokens: 4096,
          systemPrompt: persona.systemPrompt,
          pinnedFacts: [...mem.pinned, ...mem.plan.facts],
          recentTurns: [],
          summary: mem.plan.summary,
          memories: mem.plan.memories,
          webBlock: fixture?.contextBlock || undefined,
        })
      : null;
    const prompt = composePrompt({
      question: mem ? mem.plan.rewritten : c.question,
      contextBlock: ctx?.webBlock ?? fixture?.contextBlock ?? undefined,
      pinnedNotes: ctx?.pinnedFacts,
      summary: ctx?.summary,
      memories: ctx?.memories,
      searchFailed: c.web && !fixture?.contextBlock ? 'no results' : undefined,
    });
    for (let r = 0; r < runs; r++) {
      const out = await chat(persona.systemPrompt, prompt, temperature, maxTokens);
      const reply = postProcess(out.text);
      const sourceCount = c.web ? (fixture?.results?.length ?? 0) : 0;
      const g = grade(c, reply, fixture?.contextBlock ?? '', mem, sourceCount);
      rows.push({ c, run: r + 1, reply, raw: out.text, ...out, ...g, prompt, temperature });
      const bad = g.checks.filter((x) => !x.pass).map((x) => x.name);
      const memInfo = mem
        ? ` mem:f${mem.plan.facts.length}/m${mem.plan.memories.length}${mem.plan.summary ? '/s' : ''}`
        : '';
      console.log(
        `${(g.score * 100).toFixed(0).padStart(4)}%  ${c.id.padEnd(22)} ${String(out.ms).padStart(6)}ms${memInfo}  ${bad.length ? 'FAIL: ' + bad.join(', ') : 'ok'}`
      );
    }
  }

  if (rows.length === 0) {
    console.error('No cases matched — nothing to report.');
    process.exit(2);
  }

  const overall = rows.reduce((n, r) => n + r.score, 0) / rows.length;
  const hardRows = rows.filter((r) => r.c.hard);
  const hardScore = hardRows.length
    ? hardRows.reduce((n, r) => n + r.score, 0) / hardRows.length
    : 0;
  const failCounts = {};
  for (const r of rows)
    for (const x of r.checks) if (!x.pass) failCounts[x.name] = (failCounts[x.name] ?? 0) + 1;
  const temps = [...new Set(rows.map((r) => r.temperature))].join('/');
  console.log(`\nOVERALL ${(overall * 100).toFixed(1)}%  (temp ${temps}, ${rows.length} replies)`);
  if (hardRows.length > 0) {
    console.log(`  hard bench ${(hardScore * 100).toFixed(1)}%  (${hardRows.length} replies)`);
  }
  for (const [k, v] of Object.entries(failCounts).sort((a, b) => b[1] - a[1]))
    console.log(`  ${v}× ${k}`);

  // Report.
  fs.mkdirSync(REPORTS, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

  // Intent coverage: how often the answer did what the question asked for.
  const intentStats = {};
  for (const r of rows) {
    for (const c of r.checks) {
      if (!c.intent) continue;
      const bucket = (intentStats[c.intent] ??= { pass: 0, total: 0 });
      bucket.total += 1;
      if (c.pass) bucket.pass += 1;
    }
  }
  const intentRows = Object.entries(intentStats)
    .map(([intent, v]) => ({ intent, rate: v.pass / v.total, ...v }))
    .sort((a, b) => a.rate - b.rate);

  const md = [
    `# Eval ${stamp}`,
    ``,
    `Overall **${(overall * 100).toFixed(1)}%** · temperature ${temps} · ${rows.length} replies · model at ${LLM_URL}`,
    hardRows.length > 0
      ? `Hard bench **${(hardScore * 100).toFixed(1)}%** · ${hardRows.length} replies`
      : ``,
    ``,
    `| case | score | failed checks | time |`,
    `|---|---|---|---|`,
    ...rows.map(
      (r) =>
        `| ${r.c.id}${runs > 1 ? ` #${r.run}` : ''} | ${(r.score * 100).toFixed(0)}% | ${
          r.checks
            .filter((x) => !x.pass)
            .map((x) => `${x.name} (${x.why})`)
            .join('<br>') || '—'
        } | ${(r.ms / 1000).toFixed(1)}s |`
    ),
    ``,
    `## Intent coverage`,
    ``,
    `| intent | pass | checks |`,
    `|---|---|---|`,
    ...intentRows.map((i) => `| ${i.intent} | ${(i.rate * 100).toFixed(0)}% | ${i.total} |`),
    ``,
    ...rows.flatMap((r) => [
      `---`,
      ``,
      `## ${r.c.id}${runs > 1 ? ` #${r.run}` : ''} — ${(r.score * 100).toFixed(0)}%`,
      ``,
      `**Q:** ${r.c.question}`,
      ``,
      r.c.answer ? `**Reference answer:** ${r.c.answer}` : ``,
      r.c.answer ? `` : ``,
      r.reply,
      ``,
      `<details><summary>prompt (${r.promptTokens ?? '?'} tokens)</summary>`,
      ``,
      '```',
      r.prompt,
      '```',
      `</details>`,
      ``,
    ]),
  ].join('\n');
  fs.writeFileSync(path.join(REPORTS, `${stamp}.md`), md);
  fs.writeFileSync(path.join(REPORTS, 'latest.md'), md);
  fs.writeFileSync(
    path.join(REPORTS, 'latest.json'),
    JSON.stringify(
      {
        stamp,
        overall,
        hardScore: hardRows.length ? hardScore : null,
        intents: intentRows,
        rows: rows.map(({ c, run, reply, score, checks, ms, temperature }) => ({
          id: c.id,
          run,
          temperature,
          score,
          checks,
          ms,
          reply,
        })),
      },
      null,
      2
    )
  );
  console.log(`\nReport: ${path.relative(APP, path.join(REPORTS, 'latest.md'))}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
