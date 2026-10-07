import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PERSONAS } from '../personas';
import { MODEL_CATALOG, getRecommendedModelForPersona } from '../models/catalog';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { isLlamaRnAvailable } from '../llm/llamaEngine';
import { PersonaId } from '../types';
import { useTheme } from '../theme';
import { Sheet, ListGroup, ListRow } from '../ui/Sheet';
import ContextMeter from './ContextMeter';

/**
 * Per-thread persona/model switcher, opened from the chat header. Changing
 * either remounts the conversation (via the parent's key) so the LLM session
 * is reseeded with the new system prompt / model resource. Also hosts the
 * manual "Compact conversation" action.
 */
export default function ThreadSettingsSheet({
  visible,
  threadId,
  onClose,
  onCompact,
  compacting,
}: {
  visible: boolean;
  threadId: string;
  onClose: () => void;
  onCompact: () => void;
  compacting: boolean;
}) {
  const theme = useTheme();
  const thread = useChatStore((s) => s.threads.find((t) => t.id === threadId));
  const setThreadPersona = useChatStore((s) => s.setThreadPersona);
  const setThreadModel = useChatStore((s) => s.setThreadModel);
  const customModels = useSettingsStore((s) => s.customModels);
  const downloaded = useSettingsStore((s) => s.downloadedModelIds);

  if (!thread) return null;

  const recommendedId = getRecommendedModelForPersona(thread.personaId).id;
  const personaLabel = PERSONAS[thread.personaId].label;

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ListGroup title="Model">
        {MODEL_CATALOG.map((m) => (
          <ListRow
            key={m.id}
            icon="hardware-chip-outline"
            title={m.label}
            subtitle={[
              m.id === recommendedId ? `Recommended for ${personaLabel}` : null,
              `${m.params} · ${m.maker}`,
              downloaded.includes(m.id) ? null : 'downloads on first use',
            ]
              .filter(Boolean)
              .join(' · ')}
            selected={m.id === thread.modelId}
            onPress={() => setThreadModel(threadId, m.id)}
          />
        ))}
        {customModels.map((m) => (
          <ListRow
            key={m.id}
            icon="document-outline"
            title={m.label}
            subtitle={
              isLlamaRnAvailable()
                ? 'Custom GGUF'
                : 'Custom GGUF · needs a build with llama.rn, falls back to default'
            }
            selected={m.id === thread.modelId}
            onPress={() => setThreadModel(threadId, m.id)}
          />
        ))}
      </ListGroup>

      <ListGroup title="Persona">
        {Object.values(PERSONAS).map((p) => (
          <ListRow
            key={p.id}
            icon={p.icon}
            title={p.label}
            selected={p.id === thread.personaId}
            onPress={() => setThreadPersona(threadId, p.id as PersonaId)}
          />
        ))}
      </ListGroup>

      <ListGroup
        title="Context"
        footer="Summarizes this chat and replaces the history with the summary to free up the model's memory."
      >
        <View style={styles.meterRow}>
          <Text style={[styles.meterLabel, { color: theme.text }]}>Context used</Text>
          <ContextMeter threadId={threadId} />
        </View>
        <ListRow
          icon="contract-outline"
          title={compacting ? 'Compacting…' : 'Compact conversation'}
          disabled={compacting}
          onPress={() => {
            onCompact();
            onClose();
          }}
        />
      </ListGroup>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  meterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    minHeight: 48,
  },
  meterLabel: { fontSize: 16 },
});
