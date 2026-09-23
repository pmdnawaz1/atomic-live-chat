import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  interpolate,
} from 'react-native-reanimated';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useChatStore } from '../store/chatStore';
import { PERSONAS } from '../personas';
import { useTheme } from '../theme';
import { ChatThread } from '../types';

const PANEL_WIDTH_FRACTION = 0.82;

function relativeTime(ts: number): string {
  const diffMs = Date.now() - ts;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export default function ChatHistoryPanel({
  visible,
  onClose,
  onSelectThread,
  onNewChat,
  onExportThread,
  onShareThread,
  onImportLink,
  isSignedIn,
}: {
  visible: boolean;
  onClose: () => void;
  onSelectThread: (threadId: string) => void;
  onNewChat: () => void;
  onExportThread: (thread: ChatThread) => void;
  onShareThread?: (thread: ChatThread) => void;
  onImportLink?: (link: string) => void;
  isSignedIn?: boolean;
}) {
  const theme = useTheme();
  const threads = useChatStore((s) => s.threads);
  const activeThreadId = useChatStore((s) => s.activeThreadId);
  const deleteThread = useChatStore((s) => s.deleteThread);

  const [query, setQuery] = useState('');
  const [importDraft, setImportDraft] = useState('');
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(visible ? 1 : 0, { duration: 250 });
  }, [visible, progress]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(progress.value, [0, 1], [-320, 0]) }],
  }));

  const sorted = useMemo(() => {
    const filtered = query.trim()
      ? threads.filter((t) => t.title.toLowerCase().includes(query.trim().toLowerCase()))
      : threads;
    return [...filtered].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [threads, query]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}
        onTouchEnd={onClose}
      />
      <Animated.View
        style={[
          styles.panel,
          panelStyle,
          { backgroundColor: theme.bgElevated, borderRightColor: theme.border },
        ]}
      >
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>Chats</Text>
            <Pressable
              style={[styles.newChatButton, { backgroundColor: theme.accent }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onNewChat();
              }}
            >
              <Text style={styles.newChatButtonText}>+ New</Text>
            </Pressable>
          </View>

          <TextInput
            style={[styles.search, { backgroundColor: theme.bgInput, color: theme.text }]}
            placeholder="Search chats"
            placeholderTextColor={theme.textMuted}
            value={query}
            onChangeText={setQuery}
          />

          {onImportLink ? (
            <View style={styles.importRow}>
              <TextInput
                style={[styles.importInput, { backgroundColor: theme.bgInput, color: theme.text }]}
                placeholder="Paste a share link to import"
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                value={importDraft}
                onChangeText={setImportDraft}
                onSubmitEditing={() => {
                  if (importDraft.trim()) {
                    onImportLink(importDraft.trim());
                    setImportDraft('');
                  }
                }}
              />
              <Pressable
                style={[styles.importButton, { backgroundColor: theme.accent }]}
                onPress={() => {
                  if (importDraft.trim()) {
                    Haptics.selectionAsync();
                    onImportLink(importDraft.trim());
                    setImportDraft('');
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel="Import shared chat from link"
              >
                <Text style={styles.importButtonText}>Import</Text>
              </Pressable>
            </View>
          ) : null}

          <FlatList
            data={sorted}
            keyExtractor={(t) => t.id}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <ThreadRow
                thread={item}
                active={item.id === activeThreadId}
                theme={theme}
                onPress={() => {
                  Haptics.selectionAsync();
                  onSelectThread(item.id);
                }}
                onExport={() => {
                  Haptics.selectionAsync();
                  onExportThread(item);
                }}
                onShare={
                  onShareThread && isSignedIn
                    ? () => {
                        Haptics.selectionAsync();
                        onShareThread(item);
                      }
                    : undefined
                }
                onDelete={() => {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                  deleteThread(item.id);
                }}
              />
            )}
            ListEmptyComponent={
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                {query ? 'No chats match your search' : 'No chats yet'}
              </Text>
            }
          />
        </SafeAreaView>
      </Animated.View>
    </View>
  );
}

function ThreadRow({
  thread,
  active,
  theme,
  onPress,
  onExport,
  onShare,
  onDelete,
}: {
  thread: ChatThread;
  active: boolean;
  theme: ReturnType<typeof useTheme>;
  onPress: () => void;
  onExport: () => void;
  onShare?: () => void;
  onDelete: () => void;
}) {
  const persona = PERSONAS[thread.personaId];
  const lastMessage = thread.activeLeafId ? thread.nodes[thread.activeLeafId] : undefined;

  return (
    <Swipeable
      renderRightActions={() => (
        <Pressable
          style={[styles.deleteAction, { backgroundColor: theme.danger }]}
          onPress={onDelete}
        >
          <Text style={styles.deleteActionText}>Delete</Text>
        </Pressable>
      )}
    >
      <Pressable
        style={[
          styles.row,
          { borderBottomColor: theme.border },
          active && { backgroundColor: theme.accentMuted },
        ]}
        onPress={onPress}
      >
        <Text style={styles.rowEmoji}>{persona.emoji}</Text>
        <View style={styles.rowTextWrap}>
          <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
            {thread.title}
          </Text>
          <Text style={[styles.rowSnippet, { color: theme.textMuted }]} numberOfLines={1}>
            {lastMessage ? lastMessage.content || '…' : persona.description}
          </Text>
        </View>
        <Text style={[styles.rowTime, { color: theme.textMuted }]}>
          {relativeTime(thread.updatedAt)}
        </Text>
        <Pressable
          onPress={onExport}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Export chat ${thread.title}`}
        >
          <Text style={[styles.rowExport, { color: theme.textMuted }]}>📤</Text>
        </Pressable>
        {onShare ? (
          <Pressable
            onPress={onShare}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Share chat ${thread.title} with a link`}
          >
            <Text style={[styles.rowExport, { color: theme.textMuted }]}>🔗</Text>
          </Pressable>
        ) : null}
      </Pressable>
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.5)' },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: `${PANEL_WIDTH_FRACTION * 100}%`,
    maxWidth: 340,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
  },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  newChatButton: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  newChatButtonText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  search: {
    marginHorizontal: 16,
    marginVertical: 10,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  importRow: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 10,
  },
  importInput: {
    flex: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  importButton: { paddingHorizontal: 14, borderRadius: 10, justifyContent: 'center' },
  importButtonText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  list: { paddingBottom: 24 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowEmoji: { fontSize: 20 },
  rowTextWrap: { flex: 1 },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowSnippet: { fontSize: 12, marginTop: 2 },
  rowTime: { fontSize: 11 },
  rowExport: { fontSize: 15 },
  deleteAction: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 84,
  },
  deleteActionText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  emptyText: { textAlign: 'center', marginTop: 40, fontSize: 13 },
});
