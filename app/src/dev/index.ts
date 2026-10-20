/**
 * Developer tools that must never ship in a store build.
 *
 * `__DEV__` is false in release bundles, so every dev-only screen is
 * compiled out of the shipped app. The check is written defensively so the
 * module also loads in plain Node (tests, scripts).
 */

declare const __DEV__: boolean | undefined;

export function isDevToolsEnabled(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ === true;
}

export { DEV_EXPORT_FILENAME, buildDevBackupJson, writeDevBackup } from './DevExport';
