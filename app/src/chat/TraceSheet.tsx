import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Sheet } from '../ui/Sheet';
import { IconButton } from '../ui/Icon';
import { useTheme } from '../theme';
import { TurnTrace, exportTracesFormatted } from '../logging/traceLogger';

export default function TraceSheet({
  visible,
  trace,
  allTraces,
  onClose,
}: {
  visible: boolean;
  trace?: TurnTrace | null;
  allTraces?: TurnTrace[];
  onClose: () => void;
}) {
  const theme = useTheme();

  const currentTrace = trace ?? (allTraces && allTraces.length > 0 ? allTraces[0] : null);

  const handleCopy = () => {
    const text = currentTrace
      ? [
          `Turn Trace [${currentTrace.id}]`,
          `Query: ${currentTrace.originalQuery}`,
          `Rewritten: ${currentTrace.rewrittenQuery} (Intent: ${currentTrace.intent})`,
          `Recalled Facts: ${currentTrace.recalledFacts.join('; ') || 'None'}`,
          `Recalled Memories: ${currentTrace.recalledMemories.join('; ') || 'None'}`,
          `Web Search: ${
            currentTrace.webSearch
              ? `${currentTrace.webSearch.provider} (${currentTrace.webSearch.resultsCount} results, ${currentTrace.webSearch.latencyMs}ms${currentTrace.webSearch.snippetOnly ? ', snippets only' : ''})`
              : 'None'
          }`,
          `Prompt Tokens: ~${currentTrace.tokenBudget.totalPromptTokens} / ${currentTrace.tokenBudget.maxTokens}`,
          `Generation: ${currentTrace.generation.durationMs}ms (~${currentTrace.generation.tokensPerSec.toFixed(1)} tok/s)`,
          `Writeback Learned: ${currentTrace.writeback.factsLearned.join('; ') || 'None'}`,
          currentTrace.error ? `Error: ${currentTrace.error}` : 'Status: OK',
        ].join('\n')
      : exportTracesFormatted();

    void Clipboard.setStringAsync(text);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  if (!visible) return null;

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Pipeline Execution Trace</Text>
        <IconButton name="copy-outline" size={20} label="Copy trace text" onPress={handleCopy} />
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {currentTrace ? (
          <View style={styles.traceBox}>
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.accent }]}>Query & Intent</Text>
              <Text style={[styles.label, { color: theme.text }]}>
                Original: {currentTrace.originalQuery}
              </Text>
              <Text style={[styles.label, { color: theme.text }]}>
                Rewritten: {currentTrace.rewrittenQuery}
              </Text>
              <Text style={[styles.label, { color: theme.textMuted }]}>
                Intent: {currentTrace.intent}
              </Text>
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.accent }]}>Memory Recall</Text>
              <Text style={[styles.label, { color: theme.text }]}>
                Facts ({currentTrace.recalledFacts.length}):{' '}
                {currentTrace.recalledFacts.join('; ') || 'None'}
              </Text>
              <Text style={[styles.label, { color: theme.text }]}>
                Memories ({currentTrace.recalledMemories.length}):{' '}
                {currentTrace.recalledMemories.join('; ') || 'None'}
              </Text>
              <Text style={[styles.label, { color: theme.textMuted }]}>
                Rolling Summary Used: {currentTrace.summaryUsed ? 'Yes' : 'No'}
              </Text>
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.accent }]}>
                Web Search / Grounding
              </Text>
              {currentTrace.webSearch ? (
                <>
                  <Text style={[styles.label, { color: theme.text }]}>
                    Provider: {currentTrace.webSearch.provider} ({currentTrace.webSearch.latencyMs}
                    ms)
                  </Text>
                  <Text style={[styles.label, { color: theme.text }]}>
                    Results: {currentTrace.webSearch.resultsCount} (Stale:{' '}
                    {currentTrace.webSearch.stale ? 'Yes' : 'No'})
                  </Text>
                  {currentTrace.webSearch.snippetOnly ? (
                    <Text style={[styles.label, { color: theme.textMuted }]}>
                      Snippets only — no page text was read
                    </Text>
                  ) : null}
                  {currentTrace.webSearch.error ? (
                    <Text style={[styles.label, { color: theme.danger }]}>
                      Error: {currentTrace.webSearch.error}
                    </Text>
                  ) : null}
                </>
              ) : (
                <Text style={[styles.label, { color: theme.textMuted }]}>
                  No web search required
                </Text>
              )}
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.accent }]}>
                Token Budget & Assembly
              </Text>
              <Text style={[styles.label, { color: theme.text }]}>
                Prompt Tokens: ~{currentTrace.tokenBudget.totalPromptTokens} /{' '}
                {currentTrace.tokenBudget.maxTokens} cap
              </Text>
              <Text style={[styles.label, { color: theme.textMuted }]}>
                Dropped Slots: {currentTrace.tokenBudget.droppedSlots.join(', ') || 'None'}
              </Text>
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.accent }]}>Generation & Speed</Text>
              <Text style={[styles.label, { color: theme.text }]}>
                Duration: {currentTrace.generation.durationMs}ms (~
                {currentTrace.generation.tokensPerSec.toFixed(1)} tok/s)
              </Text>
              <Text style={[styles.label, { color: theme.textMuted }]}>
                Semantic Cache Hit: {currentTrace.generation.semanticCacheHit ? 'Yes' : 'No'}
              </Text>
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.accent }]}>
                Background Writeback
              </Text>
              <Text style={[styles.label, { color: theme.text }]}>
                Message Logged: {currentTrace.writeback.messageLogged ? 'Yes' : 'No'}
              </Text>
              <Text style={[styles.label, { color: theme.text }]}>
                Facts Learned: {currentTrace.writeback.factsLearned.join('; ') || 'None'}
              </Text>
            </View>

            {currentTrace.error ? (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.danger }]}>Execution Error</Text>
                <Text style={[styles.label, { color: theme.danger }]}>{currentTrace.error}</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <Text style={[styles.rawText, { color: theme.text }]}>{exportTracesFormatted()}</Text>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: { fontSize: 18, fontWeight: '700' },
  scroll: { maxHeight: 420 },
  content: { paddingBottom: 24 },
  traceBox: { gap: 12 },
  section: {
    padding: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(128,128,128,0.08)',
    gap: 4,
  },
  sectionTitle: { fontSize: 13, fontWeight: '700', marginBottom: 2 },
  label: { fontSize: 13, lineHeight: 18 },
  rawText: { fontSize: 12, fontFamily: 'monospace', lineHeight: 18 },
});
