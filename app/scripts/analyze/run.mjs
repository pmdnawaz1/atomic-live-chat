#!/usr/bin/env node
/**
 * Analyses a conversation backup exported from the phone
 * (Settings → Backup → "Save everything to device") and reports which
 * answers are bad and which file has to change to fix them.
 *
 *   node scripts/analyze/run.mjs backup.json            # markdown report
 *   node scripts/analyze/run.mjs backup.json --json     # machine-readable
 *   node scripts/analyze/run.mjs backup.json --out r.md # write the report
 *   node scripts/analyze/run.mjs backup.json --cases    # eval cases to add
 *
 * The grading is the app's own (src/dev/quality/answerChecks.ts) — the same
 * checks the on-device Quality Lab runs — so a report from the phone and a
 * report from this script agree.
 *
 * Nothing leaves the machine: the backup is read locally and never uploaded.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..', '..');
const BUILD = path.join(HERE, '.build');

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

function buildAppModules() {
  fs.rmSync(BUILD, { recursive: true, force: true });
  const entries = [
    'src/backup/format.ts',
    'src/dev/quality/answerChecks.ts',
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
        '--skipLibCheck',
        '--esModuleInterop',
        '--types',
        'node',
      ],
      { cwd: APP, stdio: 'pipe' }
    );
  } catch {
    // tsc may complain about files we do not execute; emission still happens.
  }
  const req = createRequire(import.meta.url);
  const load = (rel) => req(path.join(BUILD, rel));
  return {
    backup: load('backup/format.js'),
    report: load('dev/quality/report.js'),
    turns: load('dev/quality/turns.js'),
  };
}

function main() {
  const file = args.find((a) => !a.startsWith('--') && a !== opt('out') && a !== opt('cases'));
  if (!file) {
    console.error('Usage: node scripts/analyze/run.mjs <backup.json> [--json] [--out file]');
    process.exit(2);
  }
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) {
    console.error(`No such file: ${abs}`);
    process.exit(2);
  }

  const mods = buildAppModules();
  const raw = fs.readFileSync(abs, 'utf8');

  // Same validator the app uses to load a backup: a malformed thread is
  // skipped, never allowed to crash the analysis.
  let threads = [];
  let skipped = 0;
  try {
    const parsed = mods.backup.parseBackup(raw);
    threads = parsed.backup.threads;
    skipped = parsed.skippedThreads;
  } catch {
    // Not a backup file: accept a bare thread list too (handy for fixtures).
    const data = JSON.parse(raw);
    threads = Array.isArray(data) ? data : (data.threads ?? []);
  }

  const turns = mods.turns.extractTurns(threads);
  const analyzed = mods.report.analyzeTurns(turns);
  const report = mods.report.buildReport(analyzed);

  if (flag('json')) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (flag('cases')) {
    console.log(JSON.stringify(report.suggestions, null, 2));
    return;
  }

  const markdown = mods.report.reportToMarkdown(report, 'Answer quality (device backup)');
  console.log(markdown);
  if (skipped > 0) console.log(`\n(${skipped} malformed thread(s) skipped)`);
  const out = opt('out');
  if (out) {
    fs.writeFileSync(path.resolve(APP, out), markdown);
    console.log(`\nReport written to ${path.relative(APP, path.resolve(APP, out))}`);
  }
}

main();
