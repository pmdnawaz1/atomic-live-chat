import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import ChatConversation from './ChatConversation';
import ChatHistoryPanel from './ChatHistoryPanel';
import ContextMeter from './ContextMeter';
import ThreadSettingsSheet from './ThreadSettingsSheet';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { PERSONAS } from '../personas';
import { getModelById } from '../models/catalog';
import { useOffline } from '../network/useOffline';
import { exportThread } from '../export/exportThread';
import { useTheme } from '../theme';
import { useSessionStore } from '../sync/sessionStore';
import { useSyncStore } from '../sync/syncEngine';
import {
  importFromLink,
  revokeShareLink,
  shareThreadLink,
  syncNow,
  useSyncEngine,
} from '../sync/syncEngine';
import type { ChatThread } from '../types';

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
  // Header reflects the thread's own persona/model (set at creation, changed
  // via the sheet) — not the global defaults, which only seed new threads.
  const persona = thread ? PERSONAS[thread.personaId] : PERSONAS[activePersonaId];
  const model = thread ? getModelById(thread.modelId) : undefined;
  const customModel = useSettingsStore((s) =>
    thread ? s.customModels.find((m) => m.id === thread.modelId) : undefined
  );
  const modelLabel = model?.label ?? customModel?.label ?? 'Default model';

  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [compacting, setCompacting] = useState(false);
  const [compactNonce, setCompactNonce] = useState(0);
  const offline = useOffline();
  const isSignedIn = useSessionStore((s) => s.userId !== null);
  const syncStatus = useSyncStore((s) => s.status);
  const syncError = useSyncStore((s) => s.lastError);
  useSyncEngine();

  useEffect(() => {
    if (!activeThreadId) createThread(activePersonaId, activeModelId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadId]);

  const handleShareThread = (t: ChatThread) => {
    shareThreadLink(t.id)
      .then(({ token, url }) => {
        const baseUrl = useSessionStore.getState().baseUrl;
        const fullUrl = `${baseUrl}${url}`;
        Clipboard.setStringAsync(fullUrl).catch(() => undefined);
        Alert.alert(
          'Share link created',
          `${fullUrl}\n\nAnyone with the link sees a read-only copy.`,
          [
            { text: 'OK', style: 'default' },
            {
              text: 'Revoke link',
              style: 'destructive',
              onPress: () => {
                revokeShareLink(token).catch(() => undefined);
              },
            },
          ]
        );
      })
      .catch((err: unknown) => {
        Alert.alert(
          'Share failed',
          err instanceof Error ? err.message : 'Could not create a share link.'
        );
      });
  };

  const handleImportLink = (link: string) => {
    importFromLink(link)
      .then((newId) => {
        setActiveThread(newId);
        setHistoryOpen(false);
        void syncNow();
      })
      .catch((err: unknown) => {
        Alert.alert(
          'Import failed',
          err instanceof Error ? err.message : 'Could not import from that link.'
        );
      });
  };

  if (!activeThreadId || !thread) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']} />
    );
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
        <Pressable
          style={styles.headerTitles}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setSettingsOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Conversation settings. ${persona.label}, ${modelLabel}. Tap to change persona or model for this chat.`}
        >
          <Text style={[styles.headerTitle, { color: theme.text }]}>
            {persona.emoji} {persona.label} ▾
          </Text>
          <Text style={[styles.headerSubtitle, { color: theme.textMuted }]}>{modelLabel}</Text>
          <ContextMeter threadId={thread.id} />
        </Pressable>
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

      {offline && (
        <View style={[styles.offlineBanner, { backgroundColor: theme.accentMuted }]}>
          <Text style={[styles.offlineText, { color: theme.textMuted }]}>
            You're offline — web search and grounding are paused. Chat still works.
            {isSignedIn ? ' Sync edits will upload when you reconnect.' : ''}
          </Text>
        </View>
      )}
      {isSignedIn && (syncStatus === 'error' || syncStatus === 'offline') && !offline ? (
        <Pressable
          style={[styles.offlineBanner, { backgroundColor: theme.accentMuted }]}
          onPress={() => {
            void syncNow();
          }}
          accessibilityRole="button"
          accessibilityLabel="Retry sync"
        >
          <Text style={[styles.offlineText, { color: theme.textMuted }]}>
            Sync {syncStatus === 'offline' ? 'paused — will retry automatically' : 'failed'}
            {syncError ? `: ${syncError}` : ''}. Tap to retry.
          </Text>
        </Pressable>
      ) : null}

      <ChatConversation
        key={`${thread.id}:${thread.personaId}:${thread.modelId}`}
        threadId={thread.id}
        searchProviderId={searchProviderId}
        apiKey={apiKeys[searchProviderId]}
        offline={offline}
        compactNonce={compactNonce}
        onCompactDone={() => setCompacting(false)}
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
        onExportThread={(t) => {
          void exportThread(t, 'md');
        }}
        onShareThread={handleShareThread}
        onImportLink={handleImportLink}
        isSignedIn={isSignedIn}
      />

      <ThreadSettingsSheet
        visible={settingsOpen}
        threadId={thread.id}
        compacting={compacting}
        onClose={() => setSettingsOpen(false)}
        onCompact={() => {
          setCompacting(true);
          setCompactNonce((n) => n + 1);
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
  offlineBanner: { paddingHorizontal: 14, paddingVertical: 6 },
  offlineText: { fontSize: 12, textAlign: 'center' },
});
