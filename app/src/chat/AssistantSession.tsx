import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Alert,
  AppState,
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import MessageBubble from './MessageBubble';
import TypingIndicator from './TypingIndicator';
import PromptInputBar from './PromptInputBar';
import DownloadBanner from './DownloadBanner';
import SuggestedPrompts from './SuggestedPrompts';
import MessageActionSheet, { MessageAction } from './MessageActionSheet';
import SearchResultsSheet from './SearchResultsSheet';
import CanvasSheet from './CanvasSheet';
import type { AssistantSessionValue } from '../llm/useAssistant';
import { isCustomModelId } from '../llm/llamaEngine';
import { buildSeed, estimatePathChars } from '../llm/seed';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { useMemoryStore } from '../store/memoryStore';
import { getPath, getSiblingIds, resolveDeepestLeaf, deleteBranch } from '../store/messageTree';
import { PERSONAS, expandSlashCommand } from '../personas';
import { getModelById, DEFAULT_MODEL_ID } from '../models/catalog';
import { buildGroundingContext, needsLiveGrounding } from '../search/grounding';
import { SEARCH_PROVIDERS } from '../search';
import { fetchPageText } from '../search/readability';
import { shareMessageFile } from '../export/exportThread';
import { pickTextAttachment } from '../attachments';
import {
  cancelModelFetch,
  collectModelFileUrls,
  pauseModelFetch,
  probeDownloadCapabilities,
  resumeModelFetch,
} from '../models/storage';
import { notifyNow } from '../notifications';
import { getCachedDraft, setCachedDraft, clearCachedDraft } from '../store/draftCache';
import { useTheme } from '../theme';
import type { RootTabParamList } from '../navigation/RootNavigator';
import { MessageNode, PersonaId, SearchProviderId, SearchResult } from '../types';

export interface SessionRequest {
  seed: ReturnType<typeof buildSeed>;
  autoSend?: string;
  targetNodeId?: string;
  prefillInput?: string;
}

interface PendingContext {
  label: string;
  block: string;
}

export default function AssistantSession({
  threadId,
  personaId,
  modelId,
  session,
  autoSend,
  targetNodeId,
  prefillInput,
  searchProviderId,
  apiKey,
  offline,
  compactNonce,
  onCompactDone,
  onRebuildSession,
}: {
  threadId: string;
  personaId: PersonaId;
  modelId: string;
  /** Engine session — builtin ExecuTorch or llama.rn fallback, chosen by the caller. */
  session: AssistantSessionValue;
  autoSend?: string;
  targetNodeId?: string;
  prefillInput?: string;
  searchProviderId: SearchProviderId;
  apiKey?: string;
  offline: boolean;
  compactNonce: number;
  onCompactDone: () => void;
  onRebuildSession: (request: SessionRequest) => void;
}) {
  const theme = useTheme();
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const addMessage = useChatStore((s) => s.addMessage);
  const updateMessageContent = useChatStore((s) => s.updateMessageContent);
  const setActiveLeaf = useChatStore((s) => s.setActiveLeaf);
  const switchToSibling = useChatStore((s) => s.switchToSibling);
  const deleteBranchAction = useChatStore((s) => s.deleteBranch);
  const setMessageCitations = useChatStore((s) => s.setMessageCitations);
  const compactThread = useChatStore((s) => s.compactThread);
  const thread = useChatStore((s) => s.threads.find((t) => t.id === threadId));
  const draft = useChatStore((s) => s.drafts[threadId]);
  const setDraft = useChatStore((s) => s.setDraft);
  const clearDraft = useChatStore((s) => s.clearDraft);
  const markModelDownloaded = useSettingsStore((s) => s.markModelDownloaded);
  const pinnedNotes = useMemoryStore((s) => s.pinnedNotes);

  const persona = PERSONAS[personaId];
  const { isReady, error, downloadProgress, sendMessage, stop, modelLabel } = session;

  const [input, setInput] = useState(prefillInput ?? getCachedDraft(threadId) ?? draft ?? '');
  const [sending, setSending] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [waitingForFirstToken, setWaitingForFirstToken] = useState(false);
  const [groundingOn, setGroundingOn] = useState(persona.prefersGrounding);
  const [actionSheetFor, setActionSheetFor] = useState<MessageNode | null>(null);
  const [pendingContext, setPendingContext] = useState<PendingContext | null>(null);
  const [searchSheet, setSearchSheet] = useState<{ query: string; results: SearchResult[] } | null>(
    null
  );
  const [searching, setSearching] = useState(false);
  const [canvas, setCanvas] = useState<{ title: string; text: string } | null>(null);
  const [showJump, setShowJump] = useState(false);
  const listRef = useRef<FlashListRef<MessageNode>>(null);
  const autoSentRef = useRef(false);
  const [fetchCaps, setFetchCaps] = useState<{
    canPause: boolean;
    canResume: boolean;
    canCancel: boolean;
  } | null>(null);
  const [fetchPaused, setFetchPaused] = useState(false);

  // Download controls (pause/resume/cancel) appear only for catalog models
  // and only when the fetcher actually exposes them — custom local GGUF
  // files have nothing to pause, so the banner stays as-is for them.
  const modelUrls = useMemo(() => {
    if (isCustomModelId(modelId)) return [];
    const config = getModelById(modelId)?.config;
    return config ? collectModelFileUrls(config) : [];
  }, [modelId]);

  useEffect(() => {
    if (modelUrls.length === 0) {
      setFetchCaps(null);
      return;
    }
    void probeDownloadCapabilities(modelUrls).then(setFetchCaps);
  }, [modelUrls]);

  const runFetchOp = async (
    label: string,
    op: (urls: string[]) => Promise<void>,
    onDone?: () => void
  ) => {
    try {
      await op(modelUrls);
      onDone?.();
    } catch (e) {
      Alert.alert(label, (e as Error).message);
    }
  };
  const readyRef = useRef(isReady);
  const draftRef = useRef(input);
  const compactHandledRef = useRef(0);

  const path = thread ? getPath(thread, thread.activeLeafId) : [];
  const groundingArmed = groundingOn && !offline;

  const scrollToEnd = () => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    setShowJump(contentSize.height - (contentOffset.y + layoutMeasurement.height) > 240);
  };

  const openUrl = useCallback(
    (url: string) => {
      navigation.navigate('Browser', { url });
    },
    [navigation]
  );

  const openCanvas = useCallback((content: string, language?: string) => {
    Haptics.selectionAsync();
    setCanvas({ title: language ? `${language} snippet` : 'Snippet', text: content });
  }, []);

  // First time a catalog model becomes ready, its weights are on this
  // device. Custom GGUF files are local by definition — nothing to mark.
  useEffect(() => {
    if (isReady && !readyRef.current && !isCustomModelId(modelId)) {
      markModelDownloaded(modelId);
      if (downloadProgress > 0) {
        void notifyNow('Download complete', `${modelLabel} is ready to chat.`);
      }
    }
    readyRef.current = isReady;
  }, [isReady, downloadProgress, markModelDownloaded, modelId, modelLabel]);

  // Persist the unsent draft when this session unmounts (thread switch, branch
  // remount). Saves on blur too — persisting every keystroke would re-serialize
  // the whole chat store through MMKV each time.
  const saveDraft = useCallback(() => {
    const text = draftRef.current;
    if (text.trim()) setDraft(threadId, text);
    else clearDraft(threadId);
  }, [setDraft, clearDraft, threadId]);
  useEffect(() => () => saveDraft(), [saveDraft]);

  const handleChangeInput = (v: string) => {
    setInput(v);
    draftRef.current = v;
    setCachedDraft(threadId, v);
  };

  const streamInto = async (text: string, assistantNodeId: string) => {
    let accumulated = '';
    let lastFlush = 0;
    await sendMessage!(text, (token) => {
      setWaitingForFirstToken(false);
      accumulated += token;
      const now = Date.now();
      // Batch UI updates (~15/sec) instead of one state update per token —
      // cuts re-renders substantially on longer responses with no
      // perceptible loss of "liveness".
      if (now - lastFlush > 65) {
        lastFlush = now;
        updateMessageContent(threadId, assistantNodeId, accumulated);
        scrollToEnd();
      }
    });
    updateMessageContent(threadId, assistantNodeId, accumulated);
    scrollToEnd();
  };

  /** Assembles the prompt: pinned memory + (adaptive) live grounding + saved page context. */
  const preparePrompt = async (
    text: string
  ): Promise<{ promptText: string; citations?: SearchResult[] }> => {
    let promptText = text;
    if (pinnedNotes.length > 0) {
      promptText =
        `User's pinned notes (always apply them):\n` +
        `${pinnedNotes.map((n) => `- ${n}`).join('\n')}\n\n---\nUser question: ${text}`;
    }

    let citations: SearchResult[] | undefined;
    const shouldGround = groundingArmed || (!offline && needsLiveGrounding(text));
    if (shouldGround) {
      try {
        const model = getModelById(modelId) ?? getModelById(DEFAULT_MODEL_ID)!;
        const remaining =
          model.practicalContextTokens * 4 -
          estimatePathChars(path) -
          persona.systemPrompt.length -
          1024;
        const totalChars = Math.max(900, Math.min(6000, remaining));
        const { results, contextBlock } = await buildGroundingContext(
          text,
          searchProviderId,
          apiKey,
          3,
          totalChars
        );
        citations = results;
        if (contextBlock) {
          promptText =
            `Live web search results for grounding (cite as [1], [2], ... where used):\n\n` +
            `${contextBlock}\n\n---\n${promptText}`;
        }
      } catch (e) {
        promptText =
          `Note: a live web search was attempted but failed ` +
          `(${(e as Error).message}). Answer from your own knowledge and ` +
          `say the live lookup was unavailable.\n\n---\n${promptText}`;
      }
    }

    if (pendingContext) {
      promptText = `${pendingContext.block}\n\n---\n${promptText}`;
    }
    return { promptText, citations };
  };

  const runNewTurn = async (text: string, parentId: string | null) => {
    if (!sendMessage) return;
    setSending(true);
    setWaitingForFirstToken(true);
    const wasBackground = AppState.currentState !== 'active';
    let succeeded = false;
    try {
      const { promptText, citations } = await preparePrompt(text);

      const assistantId = addMessage(threadId, parentId, {
        role: 'assistant',
        content: '',
        citations,
      });
      setStreamingMessageId(assistantId);
      await streamInto(promptText, assistantId);
      succeeded = true;
      setPendingContext(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      addMessage(threadId, parentId, {
        role: 'assistant',
        content: `Something went wrong: ${(e as Error).message}`,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setSending(false);
      setWaitingForFirstToken(false);
      setStreamingMessageId(null);
      scrollToEnd();
      if (succeeded && wasBackground) {
        void notifyNow('Response ready', 'Your reply finished generating.');
      }
    }
  };

  // Regenerate: the user turn already exists in the tree and `targetNodeId`
  // (an empty assistant sibling) was already created before this session was
  // built — once the freshly-seeded session is ready, ground (same as a new
  // turn) and stream straight into that existing node instead of creating a
  // new one.
  useEffect(() => {
    if (autoSend && targetNodeId && isReady && !autoSentRef.current) {
      autoSentRef.current = true;
      (async () => {
        setSending(true);
        setWaitingForFirstToken(true);
        setStreamingMessageId(targetNodeId);
        try {
          const { promptText, citations } = await preparePrompt(autoSend);
          if (citations?.length) setMessageCitations(threadId, targetNodeId, citations);
          await streamInto(promptText, targetNodeId);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (e) {
          updateMessageContent(
            threadId,
            targetNodeId,
            `Something went wrong: ${(e as Error).message}`
          );
        } finally {
          setSending(false);
          setWaitingForFirstToken(false);
          setStreamingMessageId(null);
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSend, targetNodeId, isReady]);

  // Manual "Compact conversation": summarize the thread with the live model,
  // then replace history with the summary and reseed. Triggered by bumping
  // compactNonce from the thread settings sheet.
  useEffect(() => {
    if (compactNonce > 0 && compactNonce !== compactHandledRef.current && thread) {
      compactHandledRef.current = compactNonce;
      void (async () => {
        if (!sendMessage || sending) {
          onCompactDone();
          return;
        }
        if (path.length < 4) {
          onCompactDone();
          return;
        }
        setSending(true);
        try {
          const transcript = path
            .slice(-30)
            .map((n) => `${n.role}: ${n.content}`)
            .join('\n\n')
            .slice(-8000);
          let acc = '';
          await sendMessage(
            `Summarize this conversation in a few sentences, keeping names, decisions, and open questions. Reply with only the summary:\n\n${transcript}`,
            (token) => {
              acc += token;
            }
          );
          const node = compactThread(threadId, acc || transcript.slice(0, 2000));
          if (node) {
            onRebuildSession({ seed: [{ role: 'assistant', content: node.content }] });
          }
        } catch {
          // Leave history untouched on failure.
        } finally {
          setSending(false);
          onCompactDone();
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compactNonce]);

  const canSend = useMemo(
    () => isReady && !sending && input.trim().length > 0,
    [isReady, sending, input]
  );

  const handleSend = async () => {
    const text = expandSlashCommand(input.trim());
    if (!text || !thread) return;
    setInput('');
    draftRef.current = '';
    clearDraft(threadId);
    clearCachedDraft(threadId);
    const userId = addMessage(threadId, thread.activeLeafId, { role: 'user', content: text });
    scrollToEnd();
    await runNewTurn(text, userId);
  };

  const handlePickSuggestion = (prompt: string) => {
    if (!thread) return;
    clearCachedDraft(threadId);
    const userId = addMessage(threadId, thread.activeLeafId, { role: 'user', content: prompt });
    scrollToEnd();
    runNewTurn(prompt, userId);
  };

  const handleEdit = (node: MessageNode) => {
    if (!thread) return;
    setActiveLeaf(threadId, node.parentId);
    onRebuildSession({
      seed: buildSeed(thread, node.parentId),
      prefillInput: node.content,
    });
  };

  const handleRegenerate = (node: MessageNode) => {
    if (!thread || !node.parentId) return;
    const userNode = thread.nodes[node.parentId];
    if (!userNode) return;
    const newAssistantId = addMessage(threadId, userNode.id, { role: 'assistant', content: '' });
    onRebuildSession({
      seed: buildSeed(thread, userNode.parentId),
      autoSend: userNode.content,
      targetNodeId: newAssistantId,
    });
  };

  const handleSwitchSibling = useCallback(
    (node: MessageNode, direction: -1 | 1) => {
      if (!thread) return;
      const siblings = getSiblingIds(thread, node.id);
      const index = siblings.indexOf(node.id);
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= siblings.length) return;
      const targetId = siblings[nextIndex]!;
      Haptics.selectionAsync();
      const resolvedId = resolveDeepestLeaf(thread, targetId);
      switchToSibling(threadId, targetId);
      onRebuildSession({ seed: buildSeed(thread, resolvedId) });
    },
    [thread, threadId, switchToSibling, onRebuildSession]
  );

  const handleDelete = (node: MessageNode) => {
    if (!thread) return;
    const result = deleteBranch(thread, node.id);
    deleteBranchAction(threadId, node.id);
    if (result.activeLeafId !== thread.activeLeafId) {
      onRebuildSession({ seed: buildSeed(thread, result.activeLeafId) });
    }
  };

  const handleSearchWeb = async (node: MessageNode) => {
    const query = node.content;
    setSearchSheet({ query, results: [] });
    setSearching(true);
    try {
      const provider = SEARCH_PROVIDERS[searchProviderId];
      const results = await provider.search(query, apiKey);
      setSearchSheet({ query, results });
    } catch {
      setSearchSheet({ query, results: [] });
    } finally {
      setSearching(false);
    }
  };

  const handleAttach = async () => {
    const attachment = await pickTextAttachment();
    if (attachment) {
      setPendingContext(attachment);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  };

  const handleUseAsContext = async (result: SearchResult) => {
    setSearchSheet(null);
    try {
      const body = await fetchPageText(result.url, 2000);
      setPendingContext({
        label: result.title,
        block: `Saved page for context — ${result.title} (${result.url}):\n${body}`,
      });
    } catch {
      setPendingContext({
        label: result.title,
        block: `Saved reference — ${result.title} (${result.url}): ${result.snippet}`,
      });
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const buildActions = (node: MessageNode): MessageAction[] => {
    const actions: MessageAction[] = [
      {
        key: 'copy',
        label: 'Copy',
        emoji: '📋',
        onPress: () => Clipboard.setStringAsync(node.content),
      },
      {
        key: 'export',
        label: 'Export message',
        emoji: '📤',
        onPress: () => {
          void shareMessageFile(node);
        },
      },
    ];
    if (node.role === 'user') {
      actions.push(
        { key: 'edit', label: 'Edit & resend', emoji: '✏️', onPress: () => handleEdit(node) },
        {
          key: 'search',
          label: 'Search the web',
          emoji: '🔍',
          onPress: () => void handleSearchWeb(node),
        }
      );
    }
    if (node.role === 'assistant') {
      actions.push({
        key: 'regenerate',
        label: 'Regenerate',
        emoji: '🔄',
        onPress: () => handleRegenerate(node),
      });
    }
    actions.push({
      key: 'delete',
      label: 'Delete from here',
      emoji: '🗑️',
      destructive: true,
      onPress: () => handleDelete(node),
    });
    return actions;
  };

  if (!thread) return null;

  const resuming = (!!autoSend || !!targetNodeId) && !isReady && !error;

  return (
    <>
      {!isReady && !error && (
        <DownloadBanner
          label={
            downloadProgress < 1
              ? `Downloading ${modelLabel}… ${Math.round(downloadProgress * 100)}%`
              : 'Loading model…'
          }
          progress={downloadProgress}
        />
      )}
      {!!error && <DownloadBanner label={`Model error: ${error.message}`} progress={0} isError />}
      {!isReady && !error && fetchCaps && (fetchCaps.canPause || fetchCaps.canCancel) && (
        <View style={styles.fetchControls}>
          {fetchCaps.canPause && !fetchPaused && (
            <Pressable
              style={styles.fetchButton}
              onPress={() =>
                void runFetchOp('Pause download', pauseModelFetch, () => setFetchPaused(true))
              }
              accessibilityRole="button"
              accessibilityLabel="Pause model download"
            >
              <Text style={[styles.fetchButtonText, { color: theme.accent }]}>⏸ Pause</Text>
            </Pressable>
          )}
          {fetchCaps.canResume && fetchPaused && (
            <Pressable
              style={styles.fetchButton}
              onPress={() =>
                void runFetchOp('Resume download', resumeModelFetch, () => setFetchPaused(false))
              }
              accessibilityRole="button"
              accessibilityLabel="Resume model download"
            >
              <Text style={[styles.fetchButtonText, { color: theme.accent }]}>▶ Resume</Text>
            </Pressable>
          )}
          {fetchCaps.canCancel && (
            <Pressable
              style={styles.fetchButton}
              onPress={() => void runFetchOp('Cancel download', cancelModelFetch)}
              accessibilityRole="button"
              accessibilityLabel="Cancel model download"
            >
              <Text style={[styles.fetchButtonText, { color: theme.danger }]}>× Cancel</Text>
            </Pressable>
          )}
        </View>
      )}
      {resuming && (
        <View style={styles.resumeRow}>
          <Text style={[styles.resumeText, { color: theme.textMuted }]}>
            Resuming your conversation…
          </Text>
        </View>
      )}

      {path.length === 0 ? (
        <SuggestedPrompts persona={persona} onPick={handlePickSuggestion} />
      ) : (
        <View style={styles.listWrap}>
          <FlashList
            ref={listRef}
            data={path}
            keyExtractor={(m) => m.id}
            renderItem={({ item }) => {
              const siblings = getSiblingIds(thread, item.id);
              return (
                <MessageBubble
                  message={item}
                  isStreaming={item.id === streamingMessageId}
                  onLongPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    setActionSheetFor(item);
                  }}
                  onOpenUrl={openUrl}
                  onOpenCanvas={openCanvas}
                  versionIndex={siblings.length > 1 ? siblings.indexOf(item.id) : undefined}
                  versionCount={siblings.length > 1 ? siblings.length : undefined}
                  onPrevVersion={() => handleSwitchSibling(item, -1)}
                  onNextVersion={() => handleSwitchSibling(item, 1)}
                />
              );
            }}
            contentContainerStyle={styles.messages}
            onContentSizeChange={scrollToEnd}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            ListFooterComponent={waitingForFirstToken ? <TypingIndicator /> : null}
          />
          {showJump && !waitingForFirstToken && (
            <Pressable
              style={[
                styles.jumpButton,
                { backgroundColor: theme.bgElevated, borderColor: theme.border },
              ]}
              onPress={scrollToEnd}
              accessibilityRole="button"
              accessibilityLabel="Jump to latest message"
            >
              <Text style={[styles.jumpText, { color: theme.accent }]}>↓ Latest</Text>
            </Pressable>
          )}
        </View>
      )}

      {pendingContext && (
        <View style={[styles.contextChip, { borderTopColor: theme.border }]}>
          <Text style={[styles.contextChipText, { color: theme.textMuted }]} numberOfLines={1}>
            📎 {pendingContext.label}
          </Text>
          <Pressable
            onPress={() => setPendingContext(null)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Remove saved context"
          >
            <Text style={[styles.contextChipX, { color: theme.textMuted }]}>×</Text>
          </Pressable>
        </View>
      )}

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <PromptInputBar
          value={input}
          onChangeText={handleChangeInput}
          onSubmit={handleSend}
          onStop={stop}
          onBlur={saveDraft}
          onAttach={() => void handleAttach()}
          canSend={canSend}
          busy={sending}
          groundingOn={groundingArmed}
          groundingDisabled={offline}
          onToggleGrounding={() => {
            if (!offline) setGroundingOn((v) => !v);
          }}
        />
      </KeyboardAvoidingView>

      <MessageActionSheet
        visible={!!actionSheetFor}
        onClose={() => setActionSheetFor(null)}
        actions={actionSheetFor ? buildActions(actionSheetFor) : []}
      />
      <SearchResultsSheet
        visible={!!searchSheet}
        query={searchSheet?.query ?? ''}
        results={searchSheet?.results ?? []}
        loading={searching}
        onClose={() => setSearchSheet(null)}
        onOpenUrl={(url) => {
          setSearchSheet(null);
          openUrl(url);
        }}
        onUseAsContext={handleUseAsContext}
      />
      <CanvasSheet
        visible={!!canvas}
        title={canvas?.title ?? 'Canvas'}
        initialText={canvas?.text ?? ''}
        onClose={() => setCanvas(null)}
        onUseAsContext={(label, text) => {
          setPendingContext({
            label,
            block: `Canvas text for context — ${label}:\n${text}`,
          });
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  messages: { paddingVertical: 12 },
  listWrap: { flex: 1 },
  resumeRow: { alignItems: 'center', paddingVertical: 6 },
  resumeText: { fontSize: 12, fontStyle: 'italic' },
  fetchControls: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    paddingVertical: 6,
  },
  fetchButton: { paddingHorizontal: 8, paddingVertical: 4 },
  fetchButtonText: { fontSize: 13, fontWeight: '600' },
  jumpButton: {
    position: 'absolute',
    right: 16,
    bottom: 12,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  jumpText: { fontSize: 12, fontWeight: '700' },
  contextChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  contextChipText: { flex: 1, fontSize: 12 },
  contextChipX: { fontSize: 18, fontWeight: '700' },
});
