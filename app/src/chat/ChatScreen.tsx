import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import ChatConversation from './ChatConversation';
import ChatHistoryPanel from './ChatHistoryPanel';
import ContextMeter from './ContextMeter';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { PERSONAS } from '../personas';
import { getModelById } from '../models/catalog';
import { useTheme } from '../theme';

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

  useEffect(() => {
    if (!activeThreadId) createThread(activePersonaId, activeModelId);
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
          accessibilityRole="button"
          accessibilityLabel="Chat history"
        >
          <Text style={styles.menuIcon}>☰</Text>
        </Pressable>
        <View style={styles.headerTitles}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>
            {persona.emoji} {persona.label}
          </Text>
          <Text style={[styles.headerSubtitle, { color: theme.textMuted }]}>{model?.label}</Text>
          <ContextMeter threadId={thread.id} />
        </View>
        <Pressable
          style={styles.newChatIconButton}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            createThread(activePersonaId, activeModelId);
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="New chat"
        >
          <Text style={styles.menuIcon}>✎</Text>
        </Pressable>
      </Animated.View>

      <ChatConversation
        key={thread.id}
        threadId={thread.id}
        searchProviderId={searchProviderId}
        apiKey={apiKeys[searchProviderId]}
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
