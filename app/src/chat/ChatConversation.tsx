import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { PERSONAS } from '../personas';
import { buildGroundingContext, needsLiveGrounding } from '../search/grounding';
import { ChatMessage, PersonaId, SearchProviderId } from '../types';

const AnimatedFlatList = Animated.FlatList<ChatMessage>;

export default function ChatConversation({
  threadId,
  personaId,
  modelId,
  seedMessages,
  autoSend,
  prefillInput,
  searchProviderId,
  apiKey,
  onRequestResession,
}: {
  threadId: string;
  personaId: PersonaId;
  modelId: string;
  seedMessages: SeedMessage[];
  /** If set, this text is sent automatically once the (freshly seeded) session is ready — used by "Regenerate". */
  autoSend?: string;
  /**
   * Text to prefill the input with on mount — used by "Edit & resend". We
   * can't just call setInput() on the pre-edit component instance because
   * editing always triggers a reseed (a remount via a changed `key`), which
   * throws away that instance's state before the new one exists.
   */
  prefillInput?: string;
  searchProviderId: SearchProviderId;
  apiKey?: string;
  /** Asks the parent to remount this component with a new seed, e.g. after edit/regenerate. */
  onRequestResession: (params: {
    seed: SeedMessage[];
    autoSend?: string;
    prefillInput?: string;
  }) => void;
}) {
  const addMessage = useChatStore((s) => s.addMessage);
  const updateMessageContent = useChatStore((s) => s.updateMessageContent);
  const removeMessagesFrom = useChatStore((s) => s.removeMessagesFrom);
  const thread = useChatStore((s) => s.threads.find((t) => t.id === threadId));

  const persona = PERSONAS[personaId];
  const { isReady, error, downloadProgress, sendMessage, stop, catalogModel } = useAssistant(
    modelId,
    personaId,
    seedMessages
  );

  const [input, setInput] = useState(prefillInput ?? '');
  const [sending, setSending] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [waitingForFirstToken, setWaitingForFirstToken] = useState(false);
  const [groundingOn, setGroundingOn] = useState(persona.prefersGrounding);
  const [actionSheetFor, setActionSheetFor] = useState<ChatMessage | null>(null);
  const listRef = useRef<React.ElementRef<typeof AnimatedFlatList>>(null);
  const autoSentRef = useRef(false);

  const messages = thread?.messages ?? [];

  const scrollToEnd = () => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  };

  const runTurn = async (text: string) => {
    if (!sendMessage) return;
    setSending(true);
    setWaitingForFirstToken(true);

    try {
      let promptText = text;
      let citations: ChatMessage['citations'];

      const shouldGround = groundingOn || needsLiveGrounding(text);
      if (shouldGround) {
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
      }

      const assistantMsgId = addMessage(threadId, { role: 'assistant', content: '', citations });
      setStreamingMessageId(assistantMsgId);

      let accumulated = '';
      await sendMessage(promptText, (token) => {
        setWaitingForFirstToken(false);
        accumulated += token;
        updateMessageContent(threadId, assistantMsgId, accumulated);
        scrollToEnd();
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      addMessage(threadId, {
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

  // "Regenerate" remounts this component with a seed that excludes the
  // turn being redone, and asks us to auto-send the original user text
  // the moment the freshly-seeded session finishes loading.
  useEffect(() => {
    if (autoSend && isReady && !autoSentRef.current) {
      autoSentRef.current = true;
      addMessage(threadId, { role: 'user', content: autoSend });
      scrollToEnd();
      runTurn(autoSend);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSend, isReady]);

  const canSend = useMemo(
    () => isReady && !sending && input.trim().length > 0,
    [isReady, sending, input]
  );

  const handleSend = async () => {
    const text = input.trim();
    if (!text || !thread) return;
    setInput('');
    addMessage(threadId, { role: 'user', content: text });
    scrollToEnd();
    await runTurn(text);
  };

  const handlePickSuggestion = (prompt: string) => {
    if (!thread) return;
    addMessage(threadId, { role: 'user', content: prompt });
    scrollToEnd();
    runTurn(prompt);
  };

  const handleLongPressMessage = (message: ChatMessage) => setActionSheetFor(message);

  const buildActions = (message: ChatMessage): MessageAction[] => {
    const actions: MessageAction[] = [
      {
        key: 'copy',
        label: 'Copy',
        emoji: '📋',
        onPress: () => Clipboard.setStringAsync(message.content),
      },
    ];

    if (message.role === 'user') {
      actions.push({
        key: 'edit',
        label: 'Edit & resend',
        emoji: '✏️',
        onPress: () => {
          const seed: SeedMessage[] = messages
            .slice(0, messages.findIndex((m) => m.id === message.id))
            .filter((m) => m.role === 'user' || m.role === 'assistant')
            .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
          removeMessagesFrom(threadId, message.id);
          onRequestResession({ seed, prefillInput: message.content });
        },
      });
    }

    if (message.role === 'assistant') {
      actions.push({
        key: 'regenerate',
        label: 'Regenerate',
        emoji: '🔄',
        onPress: () => {
          const index = messages.findIndex((m) => m.id === message.id);
          const priorUser = [...messages.slice(0, index)].reverse().find((m) => m.role === 'user');
          if (!priorUser) return;
          const seed: SeedMessage[] = messages
            .slice(0, messages.findIndex((m) => m.id === priorUser.id))
            .filter((m) => m.role === 'user' || m.role === 'assistant')
            .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
          removeMessagesFrom(threadId, priorUser.id);
          onRequestResession({ seed, autoSend: priorUser.content });
        },
      });
    }

    actions.push({
      key: 'delete',
      label: 'Delete from here',
      emoji: '🗑️',
      destructive: true,
      onPress: () => removeMessagesFrom(threadId, message.id),
    });

    return actions;
  };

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

      {messages.length === 0 ? (
        <SuggestedPrompts persona={persona} onPick={handlePickSuggestion} />
      ) : (
        <AnimatedFlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => (
            <MessageBubble
              message={item}
              isStreaming={item.id === streamingMessageId}
              onLongPress={() => handleLongPressMessage(item)}
            />
          )}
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
