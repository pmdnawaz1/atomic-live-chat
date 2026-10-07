import React, { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTokenizer } from 'react-native-executorch';
import { useChatStore } from '../store/chatStore';
import { getPath } from '../store/messageTree';
import { getModelById, DEFAULT_MODEL_ID } from '../models/catalog';
import { useTheme } from '../theme';

/**
 * Advisory token-usage readout, not an enforced limit — see the note on
 * `practicalContextTokens` in models/catalog.ts. Recomputed only when the
 * thread's node/edge structure changes (new message, edit, branch switch),
 * not on every streaming token — re-tokenizing the whole conversation 15x/
 * sec would be wasteful for a number that's purely informational.
 */
export default function ContextMeter({ threadId }: { threadId: string }) {
  const theme = useTheme();
  const thread = useChatStore((s) => s.threads.find((t) => t.id === threadId));
  const model =
    (thread ? getModelById(thread.modelId) : undefined) ?? getModelById(DEFAULT_MODEL_ID)!;
  const { encode, isReady } = useTokenizer(model.config.tokenizerPath);
  const [tokenCount, setTokenCount] = useState<number | null>(null);

  const structureKey = thread
    ? `${thread.updatedAt}:${Object.keys(thread.nodes).length}`
    : undefined;

  const emptyPath = !thread || getPath(thread, thread.activeLeafId).length === 0;

  useEffect(() => {
    if (!thread || !encode || !isReady) return;
    const path = getPath(thread, thread.activeLeafId);
    if (path.length === 0) return;
    const text = path.map((n) => n.content).join('\n');
    let cancelled = false;
    encode(text).then((tokens) => {
      if (!cancelled) setTokenCount(tokens.length);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structureKey, encode, isReady]);

  const count = emptyPath ? 0 : tokenCount;
  if (count === null) return null;

  const pct = count / model.practicalContextTokens;
  const color = pct > 0.85 ? theme.danger : pct > 0.6 ? '#d97706' : theme.textMuted;

  return (
    <Text style={[styles.text, { color }]}>
      {count.toLocaleString()}/{model.practicalContextTokens.toLocaleString()} tokens
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 14, fontVariant: ['tabular-nums'] },
});
