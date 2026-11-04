import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useChatStore } from '../store/chatStore';
import { exportChat } from '../backup';
import { useSessionStore } from '../sync/sessionStore';
import { useTheme } from '../theme';
import { Icon, IconButton, type IconName } from '../ui/Icon';
import { Sheet, ListGroup, ListRow } from '../ui/Sheet';
import { ChatThread } from '../types';
import { deleteThreadAlertButtons, threadMatchesQuery } from './chatLogic';
import { probe } from '../logging/probes';

const DAY_MS = 24 * 60 * 60 * 1000;

function groupLabel(ts: number): string {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const t0 = startOfToday.getTime();
  if (ts >= t0) return 'Today';
  if (ts >= t0 - DAY_MS) return 'Yesterday';
  if (ts >= t0 - 7 * DAY_MS) return 'Previous 7 days';
  if (ts >= t0 - 30 * DAY_MS) return 'Previous 30 days';
  return 'Older';
}

export type SidebarDestination = 'Browser' | 'Models' | 'Settings';

export default function ChatHistoryPanel({
  visible,
  onClose,
  onSelectThread,
  onNewChat,
  onExportThread,
  onShareThread,
  onNavigate,
  isSignedIn,
}: {
  visible: boolean;
  onClose: () => void;
  onSelectThread: (threadId: string) => void;
  onNewChat: () => void;
  onExportThread: (thread: ChatThread, format: 'md' | 'pdf') => void;
  onShareThread?: (thread: ChatThread) => void;
  onNavigate: (screen: SidebarDestination) => void;
  isSignedIn?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const panelWidth = Math.min(screenWidth * 0.86, 360);

  const threads = useChatStore((s) => s.threads);
  const activeThreadId = useChatStore((s) => s.activeThreadId);
  const deleteThread = useChatStore((s) => s.deleteThread);
  const renameThread = useChatStore((s) => s.renameThread);
  const email = useSessionStore((s) => s.email);

  const [query, setQuery] = useState('');
  const [menuFor, setMenuFor] = useState<ChatThread | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null);
  const progress = useSharedValue(0);
  const dragX = useSharedValue(0);

  useEffect(() => {
    dragX.set(0);
    progress.set(withTiming(visible ? 1 : 0, { duration: 240 }));
  }, [visible, progress, dragX]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value * (1 + Math.min(0, dragX.value) / panelWidth),
  }));

  // Fully off-screen when closed: translate by the panel's own width, not a
  // fixed constant (a fixed -320 left a sliver of a wider panel visible).
  const panelStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX:
          interpolate(progress.value, [0, 1], [-panelWidth - 8, 0]) + Math.min(0, dragX.value),
      },
    ],
  }));

  const swipeToClose = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      dragX.set(Math.min(0, e.translationX));
    })
    .onEnd((e) => {
      if (e.translationX < -panelWidth * 0.3 || e.velocityX < -600) {
        runOnJS(onClose)();
      } else {
        dragX.set(withTiming(0, { duration: 160 }));
      }
    });

  const sections = useMemo(() => {
    const filtered = threads.filter((t) => threadMatchesQuery(t, query));
    const sorted = [...filtered].sort((a, b) => b.updatedAt - a.updatedAt);
    const out: { title: string; data: ChatThread[] }[] = [];
    for (const t of sorted) {
      const label = groupLabel(t.updatedAt);
      const last = out[out.length - 1];
      if (last && last.title === label) last.data.push(t);
      else out.push({ title: label, data: [t] });
    }
    return out;
  }, [threads, query]);

  const navItem = (icon: IconName, label: string, onPress: () => void) => (
    <Pressable
      key={label}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [styles.navItem, pressed && { backgroundColor: theme.bgPressed }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon name={icon} size={21} />
      <Text style={[styles.navLabel, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.overlay }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close sidebar"
        />
      </Animated.View>
      <GestureDetector gesture={swipeToClose}>
        <Animated.View
          style={[
            styles.panel,
            panelStyle,
            {
              width: panelWidth,
              backgroundColor: theme.bgSidebar,
              paddingTop: insets.top + 8,
              paddingBottom: insets.bottom,
            },
          ]}
        >
          <View style={styles.topRow}>
            <View style={[styles.search, { backgroundColor: theme.bgInput }]}>
              <Icon name="search" size={18} color={theme.textMuted} />
              <TextInput
                style={[styles.searchInput, { color: theme.text }]}
                placeholder="Search"
                placeholderTextColor={theme.textMuted}
                value={query}
                onChangeText={setQuery}
                returnKeyType="search"
              />
              {query ? (
                <Pressable
                  onPress={() => setQuery('')}
                  hitSlop={8}
                  accessibilityLabel="Clear search"
                >
                  <Icon name="close-circle" size={18} color={theme.textFaint} />
                </Pressable>
              ) : null}
            </View>
            <IconButton name="create-outline" label="New chat" onPress={onNewChat} />
          </View>

          <SectionList
            sections={sections}
            keyExtractor={(t) => t.id}
            stickySectionHeadersEnabled={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.list}
            ListHeaderComponent={
              query ? null : (
                <View style={styles.nav}>
                  {navItem('chatbubble-outline', 'New chat', onNewChat)}
                  {navItem('globe-outline', 'Browser', () => onNavigate('Browser'))}
                  {navItem('hardware-chip-outline', 'Models', () => onNavigate('Models'))}
                </View>
              )
            }
            renderSectionHeader={({ section }) => (
              <Text style={[styles.sectionHeader, { color: theme.textFaint }]}>
                {section.title}
              </Text>
            )}
            renderItem={({ item }) => {
              const active = item.id === activeThreadId;
              return (
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync();
                    onSelectThread(item.id);
                  }}
                  onLongPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    setMenuFor(item);
                  }}
                  delayLongPress={300}
                  style={({ pressed }) => [
                    styles.threadRow,
                    (active || pressed) && { backgroundColor: theme.bgPressed },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${item.title}. Long-press for options.`}
                >
                  <Text style={[styles.threadTitle, { color: theme.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                </Pressable>
              );
            }}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: theme.textMuted }]}>
                {query ? 'No chats match your search' : 'Your chats will show up here'}
              </Text>
            }
          />

          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              onNavigate('Settings');
            }}
            style={({ pressed }) => [
              styles.account,
              { borderTopColor: theme.border },
              pressed && { backgroundColor: theme.bgPressed },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Settings"
          >
            <View style={[styles.avatar, { backgroundColor: theme.accent }]}>
              {isSignedIn && email ? (
                <Text style={[styles.avatarText, { color: theme.textOnAccent }]}>
                  {email.charAt(0).toUpperCase()}
                </Text>
              ) : (
                <Icon name="person" size={16} color={theme.textOnAccent} />
              )}
            </View>
            <Text style={[styles.accountLabel, { color: theme.text }]} numberOfLines={1}>
              {isSignedIn && email ? email : 'Settings'}
            </Text>
            <Icon name="settings-outline" size={20} color={theme.textMuted} />
          </Pressable>
        </Animated.View>
      </GestureDetector>

      <Sheet visible={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor?.title}>
        <ListGroup>
          <ListRow
            icon="pencil-outline"
            title="Rename"
            onPress={() => {
              const t = menuFor;
              setMenuFor(null);
              if (t) setRenaming({ id: t.id, draft: t.title });
            }}
          />
          {menuFor && onShareThread && isSignedIn ? (
            <ListRow
              icon="link-outline"
              title="Share link"
              onPress={() => {
                const t = menuFor;
                setMenuFor(null);
                onShareThread(t);
              }}
            />
          ) : null}
          <ListRow
            icon="download-outline"
            title="Save to device"
            subtitle="Backup file you can load on any phone"
            onPress={() => {
              const t = menuFor;
              setMenuFor(null);
              if (t) {
                exportChat(t)
                  .then((r) => {
                    if (r === 'saved')
                      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  })
                  .catch((e: unknown) => Alert.alert('Save failed', (e as Error).message));
              }
            }}
          />
          <ListRow
            icon="document-text-outline"
            title="Export as PDF"
            onPress={() => {
              const t = menuFor;
              setMenuFor(null);
              if (t) onExportThread(t, 'pdf');
            }}
          />
          <ListRow
            icon="logo-markdown"
            title="Export as Markdown"
            onPress={() => {
              const t = menuFor;
              setMenuFor(null);
              if (t) onExportThread(t, 'md');
            }}
          />
          <ListRow
            icon="trash-outline"
            title="Delete"
            destructive
            onPress={() => {
              const t = menuFor;
              setMenuFor(null);
              if (t) {
                Alert.alert(
                  'Delete chat?',
                  `"${t.title}" will be permanently deleted.`,
                  deleteThreadAlertButtons(() => {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                    probe('chat.thread-delete');
                    deleteThread(t.id);
                  })
                );
              }
            }}
          />
        </ListGroup>
      </Sheet>

      <Sheet
        visible={!!renaming}
        onClose={() => setRenaming(null)}
        title="Rename chat"
        scroll={false}
      >
        <View style={[styles.renameField, { backgroundColor: theme.bgInput }]}>
          <TextInput
            style={[styles.renameInput, { color: theme.text }]}
            value={renaming?.draft ?? ''}
            onChangeText={(draft) => setRenaming((r) => (r ? { ...r, draft } : r))}
            autoFocus
            selectTextOnFocus
            maxLength={80}
            returnKeyType="done"
            onSubmitEditing={() => {
              if (renaming) renameThread(renaming.id, renaming.draft);
              setRenaming(null);
            }}
            accessibilityLabel="Chat name"
          />
        </View>
        <Pressable
          style={({ pressed }) => [
            styles.renameSave,
            { backgroundColor: theme.accent },
            pressed && { opacity: 0.85 },
          ]}
          disabled={!renaming?.draft.trim()}
          onPress={() => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            if (renaming) renameThread(renaming.id, renaming.draft);
            setRenaming(null);
          }}
          accessibilityRole="button"
          accessibilityLabel="Save name"
        >
          <Text style={[styles.renameSaveText, { color: theme.textOnAccent }]}>Save</Text>
        </Pressable>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 6,
    marginBottom: 8,
  },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
  },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 0 },
  list: { paddingHorizontal: 8, paddingBottom: 16 },
  nav: { marginBottom: 8 },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 10,
    height: 44,
    borderRadius: 12,
  },
  navLabel: { fontSize: 16 },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '600',
    paddingHorizontal: 10,
    paddingTop: 16,
    paddingBottom: 6,
  },
  threadRow: {
    paddingHorizontal: 10,
    height: 42,
    justifyContent: 'center',
    borderRadius: 12,
  },
  threadTitle: { fontSize: 15 },
  empty: { textAlign: 'center', marginTop: 32, fontSize: 14 },
  account: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 14, fontWeight: '700' },
  accountLabel: { flex: 1, fontSize: 15, fontWeight: '500' },
  renameField: { borderRadius: 14, paddingHorizontal: 14, marginBottom: 12 },
  renameInput: { fontSize: 16, minHeight: 48 },
  renameSave: { borderRadius: 24, height: 46, alignItems: 'center', justifyContent: 'center' },
  renameSaveText: { fontSize: 16, fontWeight: '600' },
});
