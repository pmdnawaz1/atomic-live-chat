import { useEffect, useState } from 'react';
import { getTurnTraces, subscribeTurnTraces, type TurnTrace } from './traceLogger';

/** Reactive turn traces: re-renders on add/clear, optionally scoped to a thread. */
export function useTurnTraces(threadId?: string): TurnTrace[] {
  const [traces, setTraces] = useState<TurnTrace[]>(() => getTurnTraces(threadId));
  // Re-seed during render when the watched thread changes (derived state —
  // no effect needed, so no cascading render).
  const [watched, setWatched] = useState(threadId);
  if (watched !== threadId) {
    setWatched(threadId);
    setTraces(getTurnTraces(threadId));
  }
  useEffect(() => {
    return subscribeTurnTraces((all) =>
      setTraces(threadId ? all.filter((t) => t.threadId === threadId) : all)
    );
  }, [threadId]);
  return traces;
}
