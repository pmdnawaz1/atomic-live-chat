import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import ChatConversation from './ChatConversation';
import ChatHistoryPanel from './ChatHistoryPanel';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { PERSONAS } from '../personas';
import { getModelById } from '../models/catalog';
import { useTheme } from '../theme';
import { SeedMessage } from '../llm/useAssistant';

interface SessionState {
  epoch: number;
  seed: SeedMessage[];
  autoSend?: string;
  prefillInput?: string;
}

function seedFromMessages(messages: { role: string; content: string }[]): SeedMessage[] {
  return messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
}

export default function ChatScreen() {
  const theme = useTheme();
  const activePersonaId = useSettingsStore((s) => s.activePersonaId);
  const activeModelId = useSettingsStore((s) => s.activeModelId);
  const searchProviderId = useSettingsStore((s) => s.searchProviderId);
  const apiKeys = useSettingsStore((s) => s.apiKeys);

  const threads = useChatStore((s) => s.threads);
  const activeThreadId = useChatStore((s) => s.activeThreadId);
  const createThread = useChatStore((s) => s.createThread);
  const setActiveThread = useChatStore((s) => s.setActiveThread);

  const thread = threads.find((t) => t.id === activeThreadId);
  const persona = PERSONAS[activePersonaId];
  const model = getModelById(activeModelId);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [session, setSession] = useState<SessionState>({ epoch: 0, seed: [] });

  useEffect(() => {
    if (!activeThreadId) {
      createThread(activePersonaId, activeModelId);
      return;
    }
    // A different thread became active (app start, or picked from history):
    // reseed a fresh session from that thread's saved messages.
    setSession((s) => ({ epoch: s.epoch + 1, seed: seedFromMessages(thread?.messages ?? []) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadId]);

  if (!activeThreadId || !thread) {
    return <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']} />;
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']}>
      <Animated.View
        entering={FadeIn.duration(200)}
        style={[styles.header, { borderBottomColor: theme.border }]}
      >
        <Pressable
          style={styles.menuButton}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setHistoryOpen(true);
          }}
          hitSlop={10}
        >
          <Text style={styles.menuIcon}>☰</Text>
        </Pressable>
        <View style={styles.headerTitles}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>
            {persona.emoji} {persona.label}
          </Text>
          <Text style={[styles.headerSubtitle, { color: theme.textMuted }]}>{model?.label}</Text>
        </View>
        <Pressable
          style={styles.newChatIconButton}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            createThread(activePersonaId, activeModelId);
          }}
          hitSlop={10}
        >
          <Text style={styles.menuIcon}>✎</Text>
        </Pressable>
      </Animated.View>

      <ChatConversation
        key={`${thread.id}:${session.epoch}`}
        threadId={thread.id}
        personaId={thread.personaId}
        modelId={thread.modelId}
        seedMessages={session.seed}
        autoSend={session.autoSend}
        prefillInput={session.prefillInput}
        searchProviderId={searchProviderId}
        apiKey={apiKeys[searchProviderId]}
        onRequestResession={({ seed, autoSend, prefillInput }) =>
          setSession((s) => ({ epoch: s.epoch + 1, seed, autoSend, prefillInput }))
        }
      />

      <ChatHistoryPanel
        visible={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onSelectThread={(id) => {
          setActiveThread(id);
          setHistoryOpen(false);
        }}
        onNewChat={() => {
          createThread(activePersonaId, activeModelId);
          setHistoryOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  menuButton: { width: 32, alignItems: 'center' },
  menuIcon: { fontSize: 20 },
  headerTitles: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  headerSubtitle: { fontSize: 11, marginTop: 1 },
  newChatIconButton: { width: 32, alignItems: 'center' },
});
