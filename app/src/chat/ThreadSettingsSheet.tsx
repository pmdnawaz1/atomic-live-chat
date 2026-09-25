import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { PERSONAS } from '../personas';
import { MODEL_CATALOG } from '../models/catalog';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { isLlamaRnAvailable } from '../llm/llamaEngine';
import { PersonaId } from '../types';
import { useTheme } from '../theme';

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

  if (!thread) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: theme.overlay }]} onPress={onClose} />
      <View style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: theme.bgElevated }]}>
          <SafeAreaView edges={['bottom']}>
            <ScrollView>
              <Text style={[styles.title, { color: theme.text }]}>This conversation</Text>

              <Text style={[styles.section, { color: theme.text }]}>Persona</Text>
              {Object.values(PERSONAS).map((p) => {
                const active = p.id === thread.personaId;
                return (
                  <Pressable
                    key={p.id}
                    style={[
                      styles.row,
                      { borderColor: theme.border },
                      active && { borderColor: theme.accent, backgroundColor: theme.accentMuted },
                    ]}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setThreadPersona(threadId, p.id as PersonaId);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${p.label} persona${active ? ', selected' : ''}`}
                  >
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      {p.emoji} {p.label}
                    </Text>
                  </Pressable>
                );
              })}

              <Text style={[styles.section, { color: theme.text }]}>Model</Text>
              {MODEL_CATALOG.map((m) => {
                const active = m.id === thread.modelId;
                return (
                  <Pressable
                    key={m.id}
                    style={[
                      styles.row,
                      { borderColor: theme.border },
                      active && { borderColor: theme.accent, backgroundColor: theme.accentMuted },
                    ]}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setThreadModel(threadId, m.id);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${m.label} model${active ? ', selected' : ''}`}
                  >
                    <Text style={[styles.rowTitle, { color: theme.text }]}>{m.label}</Text>
                    <Text style={[styles.rowDesc, { color: theme.textMuted }]}>
                      {m.params} · {m.maker}
                    </Text>
                  </Pressable>
                );
              })}

              {customModels.length > 0 && (
                <>
                  <Text style={[styles.section, { color: theme.text }]}>
                    Custom GGUF (llama.rn fallback)
                  </Text>
                  {!isLlamaRnAvailable() && (
                    <Text style={[styles.rowDesc, { color: theme.textMuted }]}>
                      llama.rn isn&apos;t in this build, so custom models fall back to the default
                      model until a build includes it.
                    </Text>
                  )}
                  {customModels.map((m) => {
                    const active = m.id === thread.modelId;
                    return (
                      <Pressable
                        key={m.id}
                        style={[
                          styles.row,
                          { borderColor: theme.border },
                          active && {
                            borderColor: theme.accent,
                            backgroundColor: theme.accentMuted,
                          },
                        ]}
                        onPress={() => {
                          Haptics.selectionAsync();
                          setThreadModel(threadId, m.id);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`${m.label} custom model${active ? ', selected' : ''}`}
                      >
                        <Text style={[styles.rowTitle, { color: theme.text }]}>{m.label}</Text>
                        <Text
                          style={[styles.rowDesc, { color: theme.textMuted }]}
                          numberOfLines={1}
                        >
                          {m.uri}
                        </Text>
                      </Pressable>
                    );
                  })}
                </>
              )}

              <Text style={[styles.section, { color: theme.text }]}>Context</Text>
              <Pressable
                style={[styles.row, { borderColor: theme.border }]}
                disabled={compacting}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  onCompact();
                  onClose();
                }}
                accessibilityRole="button"
                accessibilityLabel="Compact conversation into a summary"
              >
                <Text style={[styles.rowTitle, { color: theme.text }]}>
                  {compacting ? 'Compacting…' : '🗜 Compact conversation'}
                </Text>
                <Text style={[styles.rowDesc, { color: theme.textMuted }]}>
                  Ask the model to summarize this thread, then replace the history with the summary
                  to free context space.
                </Text>
              </Pressable>

              <Pressable style={styles.cancelRow} onPress={onClose}>
                <Text style={[styles.cancelText, { color: theme.textMuted }]}>Done</Text>
              </Pressable>
            </ScrollView>
          </SafeAreaView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 12,
    maxHeight: '80%',
  },
  title: { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  section: { fontSize: 14, fontWeight: '700', marginTop: 14, marginBottom: 6 },
  row: { borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 8 },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowDesc: { fontSize: 12, marginTop: 2 },
  cancelRow: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { fontSize: 15, fontWeight: '600' },
});
