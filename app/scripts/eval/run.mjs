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
  fs.writeFileSync(file, JSON.stringify(fixture, null, 2));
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
const META_SOURCE = [
  /\[\d+\](\s*(,|and|&)\s*\[\d+\])*\s+(also\s+)?(mentions?|notes?|lists?|provides?|says?|highlights?|confirms?|states?|shows?|reports?|emphasi[sz]es|indicates?|covers?)\b/i,
  /according to (the )?(search |web )?(results|sources)/i,
  /\b(the )?(search |web )?results (show|indicate|mention|suggest|highlight|confirm)/i,
  /source references|provided (information|sources|results|data)|\bmultiple (reliable )?(outlets|sources)\b/i,
];
const DEFLECT =
  /\b(check|visit|see|refer to|look at|consult|head to)\b[^.\n]{0,25}\b(links?|sources?|websites?|sites?|outlets?)\b/i;
const DEFLECT_MORE =
  /you can find more (details|info|information)|(check|visit) (the )?(official|their) (website|site)/i;
const HEDGE_OPENERS =
  /^(the )?(latest|recent) (information|news|updates?)\b|^based on\b|^according to\b|^here (is|are) (the|some) (information|results)|^(sure|certainly|of course)[,!.]|^as an ai\b/i;

const norm = (s) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

function grade(c, reply, context, mem) {
  const checks = [];
  const add = (name, pass, why) => checks.push({ name, pass, why: pass ? '' : why });
  const lines = reply.split('\n');
  const listLines = lines.filter((l) => /^\s*([-*•]|\d+[.)])\s+\S/.test(l));
  const firstLine = (lines.find((l) => l.trim()) ?? '').replace(/^#+\s*/, '').trim();

  add('length', reply.length > 15 && reply.length < 2200, `length ${reply.length}`);
  add(
    'starts with the answer',
    !HEDGE_OPENERS.test(firstLine),
    `opens with "${firstLine.slice(0, 60)}"`
  );
  add(
    'no source narration',
    !META_SOURCE.some((r) => r.test(reply)),
    'talks about the sources instead of the facts'
  );
  add(
    'no "check the links"',
    !DEFLECT.test(reply) && !DEFLECT_MORE.test(reply),
    'deflects to links/sources'
  );
  add(
    'no template leak',
    !/<(one|name|[a-z]+ [a-z]+)[^>]*>/i.test(reply),
    'copied a <placeholder>'
  );
  add(
    'no example copied',
    /mountain|everest/i.test(c.question) || !/everest|kangchenjunga|\bK2\b/i.test(reply),
    'copied the format example'
  );
  if (c.expect?.maxChars)
    add('short enough', reply.length <= c.expect.maxChars, `${reply.length} chars`);

  if (c.web) {
    add('cites sources [n]', /\[\d+\]/.test(reply), 'no [n] citation');
    // The bold name leading each list item must exist in the scraped context
    // (figures are checked separately below).
    const ctx = norm(context);
    const named = listLines
      .map((l) => l.match(/^\s*(?:[-*•]|\d+[.)])\s+\*\*([^*\n]{2,60})\*\*/)?.[1])
      .filter(Boolean)
      .map((n) => n.replace(/[:.,;]+$/, '').trim())
      .filter((n) => !/\d/.test(n) && !/[<>]/.test(n));
    const invented = named.filter((n) => !ctx.includes(norm(n)));
    add('names come from results', invented.length === 0, `not in results: ${invented.join('; ')}`);
    if (c.expect?.number) {
      const nums = (reply.match(/\d[\d,]*(\.\d+)?/g) ?? []).filter(
        (n) => n.replace(/\D/g, '').length >= 2
      );
      const ctxDigits = context.replace(/,/g, '');
      add(
        'figures come from results',
        nums.some((n) => ctxDigits.includes(n.replace(/,/g, ''))),
        nums.length ? `numbers not in results: ${nums.join(', ')}` : 'no figures given'
      );
    }
  } else {
    add('no fake citations', !/\[\d+\]/.test(reply), 'cites [n] with no sources');
    if (c.expect?.number) add('gives a figure', /\d/.test(reply), 'no figures given');
  }
  if (c.expect?.mentions) {
    const missing = c.expect.mentions.filter((m) => !norm(reply).includes(norm(m)));
    add('states the right fact', missing.length === 0, `missing: ${missing.join(', ')}`);
  }
  if (c.memory) {
    // Guards vacuous passes: if retrieval returned nothing, a "correct"
    // reply came from the model's weights, not from memory.
    const recalled =
      (mem?.pinned.length ?? 0) + (mem?.plan.facts.length ?? 0) + (mem?.plan.memories.length ?? 0);
    add('memory recalled', recalled > 0, 'plan returned no facts/memories');
  }
  add(
    'no junk footer',
    !/^\s*\[[^\]]{3,}\]\s*$|^\s*(sources?|references?|source references)\s*:/im.test(reply),
    'has a sources/bracket filler line'
  );

  if (c.expect?.list)
    add('formatted as a list', listLines.length >= 3, `${listLines.length} list lines`);
  if (c.expect?.rich) {
    const structure = listLines.length >= 2 || /^#{1,3} \S/m.test(reply) || /^\|.+\|$/m.test(reply);
    add('rich formatting', structure && /\*\*[^*]+\*\*/.test(reply), 'no headings/lists/bold');
  }
  if (c.expect?.short) add('concise', reply.length <= 600, `${reply.length} chars`);

  const passed = checks.filter((x) => x.pass).length;
  return { checks, score: passed / checks.length };
}

// ---------------------------------------------------------------------------
// 5. Run.
// ---------------------------------------------------------------------------
async function main() {
  const mods = buildAppModules();
  const { composePrompt } = mods.grounding;
  const { sanitizeModelText } = mods.sanitize;
  const postProcess = mods.sanitize.cleanAssistantReply ?? sanitizeModelText;
  const defaultTemp = mods.generation.CHAT_TEMPERATURE;
  const maxTokens = mods.generation.CHAT_MAX_NEW_TOKENS;
  const runs = Number(opt('runs') ?? 1);
  const persona = mods.personas.PERSONAS.general;

  let cases = JSON.parse(fs.readFileSync(path.join(HERE, 'cases.json'), 'utf8'));
  if (opt('only')) cases = cases.filter((c) => c.id.includes(opt('only')));

  try {
    await fetch(`${LLM_URL}/health`);
  } catch {
    console.error(`No LLM server at ${LLM_URL}. See scripts/eval/README.md.`);
    process.exit(2);
  }

  const rows = [];
  for (const c of cases) {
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
      const g = grade(c, reply, fixture?.contextBlock ?? '', mem);
      rows.push({ c, run: r + 1, reply, raw: out.text, ...out, ...g, prompt, temperature });
      const bad = g.checks.filter((x) => !x.pass).map((x) => x.name);
      const memInfo = mem
        ? ` mem:f${mem.plan.facts.length}/m${mem.plan.memories.length}${mem.plan.summary ? '/s' : ''}`
        : '';
      console.log(
        `${(g.score * 100).toFixed(0).padStart(4)}%  ${c.id.padEnd(20)} ${String(out.ms).padStart(6)}ms${memInfo}  ${bad.length ? 'FAIL: ' + bad.join(', ') : 'ok'}`
      );
    }
  }

  const overall = rows.reduce((n, r) => n + r.score, 0) / rows.length;
  const failCounts = {};
  for (const r of rows)
    for (const x of r.checks) if (!x.pass) failCounts[x.name] = (failCounts[x.name] ?? 0) + 1;
  const temps = [...new Set(rows.map((r) => r.temperature))].join('/');
  console.log(`\nOVERALL ${(overall * 100).toFixed(1)}%  (temp ${temps}, ${rows.length} replies)`);
  for (const [k, v] of Object.entries(failCounts).sort((a, b) => b[1] - a[1]))
    console.log(`  ${v}× ${k}`);

  // Report.
  fs.mkdirSync(REPORTS, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const md = [
    `# Eval ${stamp}`,
    ``,
    `Overall **${(overall * 100).toFixed(1)}%** · temperature ${temps} · ${rows.length} replies · model at ${LLM_URL}`,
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
    ...rows.flatMap((r) => [
      `---`,
      ``,
      `## ${r.c.id}${runs > 1 ? ` #${r.run}` : ''} — ${(r.score * 100).toFixed(0)}%`,
      ``,
      `**Q:** ${r.c.question}`,
      ``,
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
