/**
 * Background write-back queue (pipeline step 6): persistence work runs after
 * interactions settle so the next message is never blocked. Outside
 * React Native (jest) it falls back to a timer.
 */

export type WriteBackTask = () => Promise<unknown>;

const queue: WriteBackTask[] = [];
let scheduled = false;
let flushing = false;

type InteractionManagerLike = { runAfterInteractions: (fn: () => void) => void } | null;

let interactions: InteractionManagerLike | undefined;

function getInteractionManager(): InteractionManagerLike {
  if (interactions !== undefined) return interactions;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native') as {
      InteractionManager?: { runAfterInteractions: (fn: () => void) => void };
    };
    interactions = rn.InteractionManager ?? null;
  } catch {
    interactions = null;
  }
  return interactions;
}

/** Queue a persistence task; it runs after interactions settle. Never throws. */
export function scheduleWriteBack(task: WriteBackTask): void {
  queue.push(task);
  if (scheduled) return;
  scheduled = true;
  const run = () => {
    scheduled = false;
    void flushWriteBackQueue();
  };
  const manager = getInteractionManager();
  if (manager) manager.runAfterInteractions(run);
  else setTimeout(run, 0);
}

/**
 * Runs every queued task in order, counting failures instead of throwing.
 * Failures are logged: callers fire-and-forget, so a silent count would hide
 * lost write-backs.
 */
export async function flushWriteBackQueue(): Promise<{ ran: number; errors: number }> {
  if (flushing) return { ran: 0, errors: 0 };
  flushing = true;
  let ran = 0;
  let errors = 0;
  try {
    while (queue.length > 0) {
      const task = queue.shift()!;
      try {
        await task();
        ran += 1;
      } catch (err) {
        errors += 1;
        console.warn('[memory] write-back task failed:', err);
      }
    }
  } finally {
    flushing = false;
  }
  return { ran, errors };
}

export function pendingWriteBacks(): number {
  return queue.length;
}
