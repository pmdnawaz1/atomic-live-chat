#!/usr/bin/env node
/**
 * Pulls the conversations off a connected Android device and analyses them.
 *
 *   node scripts/analyze/device.mjs                     # first device
 *   node scripts/analyze/device.mjs --serial 10BD9F2QZR000BM
 *   node scripts/analyze/device.mjs --json
 *   node scripts/analyze/device.mjs --cases
 *   node scripts/analyze/device.mjs --out report.md
 *
 * How it works: debug builds write a backup of the conversations into the
 * app's own sandbox (src/dev/DevExport.ts). This script pulls that file with
 * `adb run-as` and runs the same grading as the on-device Quality Lab.
 *
 * Requirements: the device has the debug build installed, `adb` on the PATH
 * (or ANDROID_HOME/platform-tools), and the app has been opened at least
 * once since the last reload.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..', '..');
const PACKAGE = 'com.personalsmartai.app';
const FILE_IN_APP = 'files/conversations-backup.json';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

function adbPath() {
  if (process.env.ADB) return process.env.ADB;
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  const candidates = [
    sdk ? path.join(sdk, 'platform-tools', 'adb.exe') : null,
    sdk ? path.join(sdk, 'platform-tools', 'adb') : null,
    path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
    path.join(os.homedir(), 'Library', 'Android', 'sdk', 'platform-tools', 'adb'),
    'adb',
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      execFileSync(c, ['version'], { stdio: 'pipe' });
      return c;
    } catch {
      // try the next candidate
    }
  }
  throw new Error('adb not found — set ANDROID_HOME or ADB.');
}

function adb(adbBin, serial, argsList) {
  return execFileSync(adbBin, serial ? ['-s', serial, ...argsList] : argsList, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

function pickDevice(adbBin, serial) {
  if (serial) return serial;
  const out = adb(adbBin, null, ['devices']);
  const devices = out
    .split('\n')
    .slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter((p) => p[1] === 'device')
    .map((p) => p[0]);
  if (devices.length === 0) throw new Error('No device connected (adb devices).');
  if (devices.length > 1) {
    console.error(`Several devices connected: ${devices.join(', ')} — using ${devices[0]}.`);
  }
  return devices[0];
}

function main() {
  const adbBin = adbPath();
  const serial = pickDevice(adbBin, opt('serial'));

  let raw;
  try {
    raw = adb(adbBin, serial, ['exec-out', 'run-as', PACKAGE, 'cat', FILE_IN_APP]);
  } catch (e) {
    console.error(
      `Could not read ${FILE_IN_APP} from ${PACKAGE} on ${serial}.\n` +
        'The app must be a debug build that has been opened after the last reload\n' +
        '(the debug export runs on app start).'
    );
    console.error(String(e.stderr ?? e.message));
    process.exit(2);
  }

  const local = path.join(os.tmpdir(), `device-backup-${serial}.json`);
  fs.writeFileSync(local, raw, 'utf8');
  console.error(`Pulled ${raw.length} bytes → ${local}`);

  // Reuse the analyzer CLI so both paths grade identically.
  const analyzeArgs = [path.join(HERE, 'run.mjs'), local];
  if (flag('json')) analyzeArgs.push('--json');
  if (flag('cases')) analyzeArgs.push('--cases');
  const out = opt('out');
  if (out) analyzeArgs.push('--out', out);
  execFileSync(process.execPath, analyzeArgs, { stdio: 'inherit', cwd: APP });
}

main();
