import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import Animated from 'react-native-reanimated';
import MessageBubble from './MessageBubble';
import TypingIndicator from './TypingIndicator';
import PromptInputBar from './PromptInputBar';
import DownloadBanner from './DownloadBanner';
import SuggestedPrompts from './SuggestedPrompts';
import MessageActionSheet, { MessageAction } from './MessageActionSheet';
import { useAssistant, SeedMessage } from '../llm/useAssistant';
import { useChatStore } from '../store/chatStore';
import { getPath, getSiblingIds, resolveDeepestLeaf, deleteBranch } from '../store/messageTree';
import { PERSONAS } from '../personas';
import { buildGroundingContext, needsLiveGrounding } from '../search/grounding';
import { MessageNode, PersonaId, SearchProviderId } from '../types';

const AnimatedFlatList = Animated.FlatList<MessageNode>;

export interface SessionRequest {
  seed: SeedMessage[];
  autoSend?: string;
  targetNodeId?: string;
  prefillInput?: string;
}

function seedFromPath(path: MessageNode[]): SeedMessage[] {
  return path.map((n) => ({ role: n.role, content: n.content }));
}

export default function AssistantSession({
  threadId,
  personaId,
  modelId,
  seed,
  autoSend,
  targetNodeId,
  prefillInput,
  searchProviderId,
  apiKey,
  onRebuildSession,
}: {
  threadId: string;
  personaId: PersonaId;
  modelId: string;
  seed: SeedMessage[];
  autoSend?: string;
  targetNodeId?: string;
  prefillInput?: string;
  searchProviderId: SearchProviderId;
  apiKey?: string;
  onRebuildSession: (request: SessionRequest) => void;
}) {
  const addMessage = useChatStore((s) => s.addMessage);
  const updateMessageContent = useChatStore((s) => s.updateMessageContent);
  const setActiveLeaf = useChatStore((s) => s.setActiveLeaf);
  const switchToSibling = useChatStore((s) => s.switchToSibling);
  const deleteBranchAction = useChatStore((s) => s.deleteBranch);
  const thread = useChatStore((s) => s.threads.find((t) => t.id === threadId));

  const persona = PERSONAS[personaId];
  const { isReady, error, downloadProgress, sendMessage, stop, catalogModel } = useAssistant(
    modelId,
    personaId,
    seed
  );

  const [input, setInput] = useState(prefillInput ?? '');
  const [sending, setSending] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [waitingForFirstToken, setWaitingForFirstToken] = useState(false);
  const [groundingOn, setGroundingOn] = useState(persona.prefersGrounding);
  const [actionSheetFor, setActionSheetFor] = useState<MessageNode | null>(null);
  const listRef = useRef<React.ElementRef<typeof AnimatedFlatList>>(null);
  const autoSentRef = useRef(false);

  const path = thread ? getPath(thread, thread.activeLeafId) : [];

  const scrollToEnd = () => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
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

  const runNewTurn = async (text: string, parentId: string | null) => {
    if (!sendMessage) return;
    setSending(true);
    setWaitingForFirstToken(true);
    try {
      let promptText = text;
      let citations: MessageNode['citations'];

      const shouldGround = groundingOn || needsLiveGrounding(text);
      if (shouldGround) {
        try {
          const { results, contextBlock } = await buildGroundingContext(
            text,
            searchProviderId,
            apiKey
          );
          citations = results;
          if (contextBlock) {
            promptText =
              `Live web search results for grounding (cite as [1], [2], ... where used):\n\n` +
              `${contextBlock}\n\n---\nUser question: ${text}`;
          }
        } catch (e) {
          // A failed search (no connectivity, rate-limited scraper, missing
          // Brave/Tavily key) must not nuke the whole turn — answer from the
          // model's own knowledge instead of persisting an error as a reply.
          promptText =
            `Note: a live web search was attempted but failed ` +
            `(${(e as Error).message}). Answer from your own knowledge and ` +
            `say the live lookup was unavailable.\n\n---\nUser question: ${text}`;
        }
      }

      const assistantId = addMessage(threadId, parentId, {
        role: 'assistant',
        content: '',
        citations,
      });
      setStreamingMessageId(assistantId);
      await streamInto(promptText, assistantId);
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
    }
  };

  // Regenerate: the user turn already exists in the tree and `targetNodeId`
  // (an empty assistant sibling) was already created before this session was
  // built — once the freshly-seeded session is ready, resend the same user
  // text and stream straight into that existing node instead of creating a
  // new one.
  useEffect(() => {
    if (autoSend && targetNodeId && isReady && !autoSentRef.current) {
      autoSentRef.current = true;
      (async () => {
        setSending(true);
        setWaitingForFirstToken(true);
        setStreamingMessageId(targetNodeId);
        try {
          await streamInto(autoSend, targetNodeId);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (e) {
          updateMessageContent(threadId, targetNodeId, `Something went wrong: ${(e as Error).message}`);
        } finally {
          setSending(false);
          setWaitingForFirstToken(false);
          setStreamingMessageId(null);
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSend, targetNodeId, isReady]);

  const canSend = useMemo(
    () => isReady && !sending && input.trim().length > 0,
    [isReady, sending, input]
  );

  const handleSend = async () => {
    const text = input.trim();
    if (!text || !thread) return;
    setInput('');
    const userId = addMessage(threadId, thread.activeLeafId, { role: 'user', content: text });
    scrollToEnd();
    await runNewTurn(text, userId);
  };

  const handlePickSuggestion = (prompt: string) => {
    if (!thread) return;
    const userId = addMessage(threadId, thread.activeLeafId, { role: 'user', content: prompt });
    scrollToEnd();
    runNewTurn(prompt, userId);
  };

  const handleEdit = (node: MessageNode) => {
    if (!thread) return;
    setActiveLeaf(threadId, node.parentId);
    onRebuildSession({
      seed: seedFromPath(getPath(thread, node.parentId)),
      prefillInput: node.content,
    });
  };

  const handleRegenerate = (node: MessageNode) => {
    if (!thread || !node.parentId) return;
    const userNode = thread.nodes[node.parentId];
    if (!userNode) return;
    const newAssistantId = addMessage(threadId, userNode.id, { role: 'assistant', content: '' });
    onRebuildSession({
      seed: seedFromPath(getPath(thread, userNode.parentId)),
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
      onRebuildSession({ seed: seedFromPath(getPath(thread, resolvedId)) });
    },
    [thread, threadId, switchToSibling, onRebuildSession]
  );

  const handleDelete = (node: MessageNode) => {
    if (!thread) return;
    const result = deleteBranch(thread, node.id);
    deleteBranchAction(threadId, node.id);
    if (result.activeLeafId !== thread.activeLeafId) {
      onRebuildSession({ seed: seedFromPath(getPath(thread, result.activeLeafId)) });
    }
  };

  const buildActions = (node: MessageNode): MessageAction[] => {
    const actions: MessageAction[] = [
      {
        key: 'copy',
        label: 'Copy',
        emoji: '📋',
        onPress: () => Clipboard.setStringAsync(node.content),
      },
    ];
    if (node.role === 'user') {
      actions.push({ key: 'edit', label: 'Edit & resend', emoji: '✏️', onPress: () => handleEdit(node) });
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

  return (
    <>
      {!isReady && !error && (
        <DownloadBanner
          label={
            downloadProgress < 1
              ? `Downloading ${catalogModel.label}… ${Math.round(downloadProgress * 100)}%`
              : 'Loading model…'
          }
          progress={downloadProgress}
        />
      )}
      {!!error && <DownloadBanner label={`Model error: ${error.message}`} progress={0} isError />}

      {path.length === 0 ? (
        <SuggestedPrompts persona={persona} onPick={handlePickSuggestion} />
      ) : (
        <AnimatedFlatList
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
                versionIndex={siblings.length > 1 ? siblings.indexOf(item.id) : undefined}
                versionCount={siblings.length > 1 ? siblings.length : undefined}
                onPrevVersion={() => handleSwitchSibling(item, -1)}
                onNextVersion={() => handleSwitchSibling(item, 1)}
              />
            );
          }}
          contentContainerStyle={styles.messages}
          onContentSizeChange={scrollToEnd}
          ListFooterComponent={waitingForFirstToken ? <TypingIndicator /> : null}
        />
      )}

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <PromptInputBar
          value={input}
          onChangeText={setInput}
          onSubmit={handleSend}
          onStop={stop}
          canSend={canSend}
          busy={sending}
          groundingOn={groundingOn}
          onToggleGrounding={() => setGroundingOn((v) => !v)}
        />
      </KeyboardAvoidingView>

      <MessageActionSheet
        visible={!!actionSheetFor}
        onClose={() => setActionSheetFor(null)}
        actions={actionSheetFor ? buildActions(actionSheetFor) : []}
      />
    </>
  );
}

const styles = StyleSheet.create({
  messages: { paddingVertical: 12, flexGrow: 1 },
});
