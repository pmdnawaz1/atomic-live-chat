import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import MessageBubble from './MessageBubble';
import TypingIndicator from './TypingIndicator';
import PromptInputBar from './PromptInputBar';
import DownloadBanner from './DownloadBanner';
import { useAssistant } from '../llm/useAssistant';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { PERSONAS } from '../personas';
import { buildGroundingContext, needsLiveGrounding } from '../search/grounding';
import { ChatMessage } from '../types';

const AnimatedFlatList = Animated.FlatList<ChatMessage>;

export default function ChatScreen() {
  const activePersonaId = useSettingsStore((s) => s.activePersonaId);
  const activeModelId = useSettingsStore((s) => s.activeModelId);
  const searchProviderId = useSettingsStore((s) => s.searchProviderId);
  const apiKeys = useSettingsStore((s) => s.apiKeys);

  const threads = useChatStore((s) => s.threads);
  const activeThreadId = useChatStore((s) => s.activeThreadId);
  const createThread = useChatStore((s) => s.createThread);
  const addMessage = useChatStore((s) => s.addMessage);
  const updateMessageContent = useChatStore((s) => s.updateMessageContent);

  const thread = threads.find((t) => t.id === activeThreadId);
  const persona = PERSONAS[activePersonaId];

  const { isReady, error, downloadProgress, sendMessage, catalogModel } = useAssistant(
    activeModelId,
    activePersonaId
  );

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [waitingForFirstToken, setWaitingForFirstToken] = useState(false);
  const [groundingOn, setGroundingOn] = useState(persona.prefersGrounding);
  const listRef = useRef<React.ElementRef<typeof AnimatedFlatList>>(null);

  useEffect(() => {
    setGroundingOn(persona.prefersGrounding);
  }, [persona.prefersGrounding]);

  useEffect(() => {
    if (!activeThreadId) createThread(activePersonaId, activeModelId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const messages = thread?.messages ?? [];

  const canSend = useMemo(
    () => isReady && !sending && input.trim().length > 0,
    [isReady, sending, input]
  );

  const scrollToEnd = () => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  };

  const handleSend = async () => {
    if (!thread || !sendMessage) return;
    const text = input.trim();
    if (!text) return;
    setInput('');
    setSending(true);
    setWaitingForFirstToken(true);

    addMessage(thread.id, { role: 'user', content: text });
    scrollToEnd();

    try {
      let promptText = text;
      let citations: ChatMessage['citations'];

      const shouldGround = groundingOn || needsLiveGrounding(text);
      if (shouldGround) {
        const { results, contextBlock } = await buildGroundingContext(
          text,
          searchProviderId,
          apiKeys[searchProviderId]
        );
        citations = results;
        if (contextBlock) {
          promptText =
            `Live web search results for grounding (cite as [1], [2], ... where used):\n\n` +
            `${contextBlock}\n\n---\nUser question: ${text}`;
        }
      }

      const assistantMsgId = addMessage(thread.id, {
        role: 'assistant',
        content: '',
        citations,
      });
      setStreamingMessageId(assistantMsgId);

      let accumulated = '';
      await sendMessage(promptText, (token) => {
        if (waitingForFirstToken) setWaitingForFirstToken(false);
        accumulated += token;
        updateMessageContent(thread.id, assistantMsgId, accumulated);
        scrollToEnd();
      });
    } catch (e) {
      addMessage(thread.id, {
        role: 'assistant',
        content: `Something went wrong: ${(e as Error).message}`,
      });
    } finally {
      setSending(false);
      setWaitingForFirstToken(false);
      setStreamingMessageId(null);
      scrollToEnd();
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Animated.View entering={FadeIn.duration(200)} style={styles.header}>
        <Text style={styles.headerTitle}>{persona.label}</Text>
        <Text style={styles.headerSubtitle}>{catalogModel.label}</Text>
      </Animated.View>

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

      <AnimatedFlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => (
          <MessageBubble message={item} isStreaming={item.id === streamingMessageId} />
        )}
        contentContainerStyle={styles.messages}
        onContentSizeChange={scrollToEnd}
        ListFooterComponent={waitingForFirstToken ? <TypingIndicator /> : null}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <PromptInputBar
          value={input}
          onChangeText={setInput}
          onSubmit={handleSend}
          canSend={canSend}
          busy={sending}
          groundingOn={groundingOn}
          onToggleGrounding={() => setGroundingOn((v) => !v)}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#ddd',
  },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  headerSubtitle: { fontSize: 12, color: '#888', marginTop: 2 },
  messages: { paddingVertical: 12, flexGrow: 1 },
});
