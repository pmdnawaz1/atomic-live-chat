import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import ChatConversation from './ChatConversation';
import ChatHistoryPanel from './ChatHistoryPanel';
import ThreadSettingsSheet from './ThreadSettingsSheet';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { PERSONAS } from '../personas';
import { getModelById } from '../models/catalog';
import { useOffline } from '../network/useOffline';
import { exportThread } from '../export/exportThread';
import { exportFailureMessage } from './chatLogic';
import { useTheme } from '../theme';
import { probe } from '../logging/probes';
import { Icon, IconButton } from '../ui/Icon';
import { useSessionStore } from '../sync/sessionStore';
import {
  useSyncStore,
  revokeShareLink,
  shareThreadAfterSync,
  syncNow,
  useSyncEngine,
} from '../sync/syncEngine';
import type { RootStackParamList } from '../navigation/RootNavigator';
import type { ChatThread } from '../types';

export default function ChatScreen() {
  const theme = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Chat'>>();
  const initialPendingContext = route.params?.pendingContext;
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

  // Consume send-to-chat params exactly once. ChatConversation adopts the
  // incoming value during render (above), so clearing here is safe — and
  // without this a dismissed attachment resurrects on every thread-switch
  // remount, since the keyed conversation re-seeds from these stale params.
  useEffect(() => {
    if (route.params?.pendingContext) {
      navigation.setParams({ pendingContext: undefined });
    }
  }, [navigation, route.params?.pendingContext]);

  // A prefill (debug lab) is kept in the route params: ChatConversation
  // adopts it into state, so clearing it here would empty the composer.
  useEffect(() => {
    if (route.params?.prefill) {
      navigation.setParams({ prefill: undefined, prefillId: undefined });
    }
  }, [navigation, route.params?.prefill]);

  // Reuse an untouched empty chat instead of piling up blank threads.
  const startNewChat = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    probe('chat.new-chat');
    if (thread && Object.keys(thread.nodes).length === 0) return;
    createThread(activePersonaId, activeModelId);
  };

  const handleShareThread = (t: ChatThread) => {
    // Push first: a thread this device never synced has no server row, so
    // sharing it directly fails with NOT_FOUND Unknown thread.
    shareThreadAfterSync(t.id)
      .then(({ token, url }) => {
        const baseUrl = useSessionStore.getState().baseUrl;
        const fullUrl = `${baseUrl}${url}`;
        Clipboard.setStringAsync(fullUrl).catch(() => undefined);
        // A link built on a localhost/LAN server URL only opens on this device
        // or network — say so instead of handing out a dead link.
        const privateHost =
          /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(baseUrl);
        Alert.alert(
          'Link copied',
          `${fullUrl}\n\n${
            privateHost
              ? 'Heads up: your server URL is local, so this link only opens on your own network. To share with others, sign in against a public server URL (e.g. your tunnel).'
              : 'Anyone with the link sees a read-only copy.'
          }`,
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

  if (!activeThreadId || !thread) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']} />
    );
  }

  const syncProblem =
    isSignedIn && (syncStatus === 'error' || syncStatus === 'offline') && !offline;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']}>
      <View style={styles.header}>
        <IconButton
          name="reorder-two-outline"
          size={26}
          label="Open sidebar"
          onPress={() => {
            probe('chat.history-open');
            setHistoryOpen(true);
          }}
        />
        <Pressable
          style={({ pressed }) => [styles.headerTitles, pressed && { opacity: 0.6 }]}
          onPress={() => {
            Haptics.selectionAsync();
            probe('chat.thread-settings');
            setSettingsOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${persona.label}, ${modelLabel}. Change persona or model for this chat.`}
        >
          <View style={styles.titleRow}>
            <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
              {persona.label}
            </Text>
            <Icon name="chevron-forward" size={14} color={theme.textMuted} />
          </View>
          <Text style={[styles.headerSubtitle, { color: theme.textMuted }]} numberOfLines={1}>
            {modelLabel}
          </Text>
        </Pressable>
        <IconButton name="create-outline" label="New chat" onPress={startNewChat} />
      </View>

      {offline || syncProblem ? (
        <Pressable
          disabled={!syncProblem}
          onPress={() => void syncNow()}
          style={[styles.notice, { backgroundColor: theme.bgInput }]}
          accessibilityRole={syncProblem ? 'button' : undefined}
        >
          <Icon
            name={offline ? 'cloud-offline-outline' : 'sync-outline'}
            size={15}
            color={theme.textMuted}
          />
          <Text style={[styles.noticeText, { color: theme.textMuted }]} numberOfLines={2}>
            {offline
              ? `Offline — web search is paused, chat still works.${isSignedIn ? ' Sync resumes when you reconnect.' : ''}`
              : `Sync ${syncStatus === 'offline' ? 'paused' : 'failed'}${syncError ? `: ${syncError}` : ''}. Tap to retry.`}
          </Text>
        </Pressable>
      ) : null}

      {/* 'padding' measures the real overlap with the keyboard, so it's
          correct whether or not Android resizes the window (edge-to-edge
          doesn't). */}
      <KeyboardAvoidingView style={styles.body} behavior="padding">
        <ChatConversation
          key={`${thread.id}:${thread.personaId}:${thread.modelId}`}
          threadId={thread.id}
          searchProviderId={searchProviderId}
          apiKey={apiKeys[searchProviderId]}
          offline={offline}
          compactNonce={compactNonce}
          initialPendingContext={initialPendingContext}
          initialPrefill={route.params?.prefill}
          initialPrefillKey={route.params?.prefillId}
          onCompactDone={() => setCompacting(false)}
        />
      </KeyboardAvoidingView>

      <ChatHistoryPanel
        visible={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onSelectThread={(id) => {
          probe('chat.thread-switch');
          setActiveThread(id);
          setHistoryOpen(false);
        }}
        onNewChat={() => {
          startNewChat();
          setHistoryOpen(false);
        }}
        onNavigate={(screen) => {
          setHistoryOpen(false);
          navigation.navigate(screen);
        }}
        onExportThread={(t, format) => {
          exportThread(t, format).catch((e: unknown) =>
            Alert.alert('Export failed', exportFailureMessage(e))
          );
        }}
        onShareThread={handleShareThread}
        isSignedIn={isSignedIn}
      />

      <ThreadSettingsSheet
        visible={settingsOpen}
        threadId={thread.id}
        compacting={compacting}
        onClose={() => setSettingsOpen(false)}
        onCompact={() => {
          probe('chat.compact');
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
    paddingHorizontal: 6,
    height: 56,
  },
  headerTitles: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerTitle: { fontSize: 17, fontWeight: '600' },
  headerSubtitle: { fontSize: 12, marginTop: 1 },
  body: { flex: 1 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  noticeText: { flex: 1, fontSize: 12 },
});
