/**
 * Which models currently hold native weights, by model id.
 *
 * The ExecuTorch runner keeps one model's weights mapped while its session is
 * mounted, and deleting those files from under it (Models screen) corrupts the
 * live session. Both engine hooks register here once their weights are loaded
 * and unregister on teardown, so the Models screen can refuse a delete that
 * would yank a live runner's weights. Refcounted: StrictMode-style
 * mount/unmount pairs and overlapping sessions of one model stay correct.
 */

const holders = new Map<string, number>();

/** The session for `modelId` now holds native weights (call once it is loaded). */
export function markModelLoaded(modelId: string): void {
  holders.set(modelId, (holders.get(modelId) ?? 0) + 1);
}

/** Paired with `markModelLoaded` — call on session teardown or model switch. */
export function markModelUnloaded(modelId: string): void {
  const left = (holders.get(modelId) ?? 0) - 1;
  if (left <= 0) holders.delete(modelId);
  else holders.set(modelId, left);
}

/** True while any live session holds `modelId`'s weights. */
export function isModelLoaded(modelId: string): boolean {
  return holders.has(modelId);
}
