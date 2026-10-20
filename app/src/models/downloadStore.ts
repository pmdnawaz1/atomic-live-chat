import { create } from 'zustand';
import { deletePartialModelFiles, hasPartialModelFiles } from './storage';

/**
 * Transient (never persisted) download mirror, shared by the mounted chat
 * session hook and the Models screen. The ExecuTorch download hook only
 * reports progress to the component that mounts it, so without this the
 * catalog rows could never show progress/pause/resume/cancel — that UI
 * existed only in the chat banner.
 */
interface DownloadState {
  /** 0..1 progress by model id, while a session for that model is mounted. */
  progress: Record<string, number>;
  /** Paused transfers by model id (pause aborts the transfer, keeps partials). */
  paused: Record<string, boolean>;
  setProgress: (modelId: string, progress: number) => void;
  setPaused: (modelId: string, paused: boolean) => void;
  /** Forgets a model entirely (session unmounted). */
  clear: (modelId: string) => void;
}

export const useDownloadStore = create<DownloadState>()((set) => ({
  progress: {},
  paused: {},
  setProgress: (modelId, progress) =>
    set((s) => ({ progress: { ...s.progress, [modelId]: progress } })),
  setPaused: (modelId, paused) => set((s) => ({ paused: { ...s.paused, [modelId]: paused } })),
  clear: (modelId) =>
    set((s) => {
      const progress = { ...s.progress };
      const paused = { ...s.paused };
      delete progress[modelId];
      delete paused[modelId];
      return { progress, paused };
    }),
}));

/**
 * True while `modelId` has an unfinished download on record — deleting
 * weights then would yank files from under the live transfer. Paused counts
 * too: the abort lands asynchronously, so a delete in that window races it.
 */
export function downloadBlocksDelete(progress: number | undefined, downloaded: boolean): boolean {
  if (downloaded) return false;
  return progress !== undefined && progress < 1;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Engine-level cancel primitive the download contract was missing: pause the
 * transfer, then reap its partial files. The pause aborts the native transfer
 * on the hook's next effect pass, so instead of the old fixed 500ms sleep the
 * reaping loops until no partial remains (bounded at ~2s) — deterministic no
 * matter when the abort lands. Only `.partial`/`.chunk`/`.downloading` files
 * go: a transfer that finished in the race window keeps its complete weights.
 * Returns how many partial files were removed.
 */
export async function cancelModelDownload(modelId: string, config: unknown): Promise<number> {
  useDownloadStore.getState().setPaused(modelId, true);
  let removed = 0;
  const deadline = Date.now() + 2000;
  for (;;) {
    removed += await deletePartialModelFiles(config);
    if (!(await hasPartialModelFiles(config))) break;
    if (Date.now() >= deadline) break;
    await sleep(100);
  }
  useDownloadStore.getState().setProgress(modelId, 0);
  return removed;
}
