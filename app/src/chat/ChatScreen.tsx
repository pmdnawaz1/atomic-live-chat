import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MessageBubble from './MessageBubble';
import { useAssistant } from '../llm/useAssistant';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { PERSONAS } from '../personas';
import { buildGroundingContext, needsLiveGrounding } from '../search/grounding';
import { ChatMessage } from '../types';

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
  const [groundingOn, setGroundingOn] = useState(persona.prefersGrounding);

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

  const handleSend = async () => {
    if (!thread || !sendMessage) return;
    const text = input.trim();
    if (!text) return;
    setInput('');
    setSending(true);

    addMessage(thread.id, { role: 'user', content: text });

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

      let accumulated = '';
      await sendMessage(promptText, (token) => {
        accumulated += token;
        updateMessageContent(thread.id, assistantMsgId, accumulated);
      });
    } catch (e) {
      addMessage(thread.id, {
        role: 'assistant',
        content: `Something went wrong: ${(e as Error).message}`,
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{persona.label}</Text>
        <Text style={styles.headerSubtitle}>{catalogModel.label}</Text>
      </View>

      {!isReady && !error && (
        <View style={styles.banner}>
          <ActivityIndicator size="small" />
          <Text style={styles.bannerText}>
            {downloadProgress < 1
              ? `Downloading ${catalogModel.label}… ${Math.round(downloadProgress * 100)}%`
              : 'Loading model…'}
          </Text>
        </View>
      )}
      {!!error && (
        <View style={[styles.banner, styles.bannerError]}>
          <Text style={styles.bannerText}>Model error: {error.message}</Text>
        </View>
      )}

      <FlatList
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => <MessageBubble message={item} />}
        contentContainerStyle={styles.messages}
      />

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.inputRow}>
          <Pressable
            style={[styles.groundingToggle, groundingOn && styles.groundingToggleOn]}
            onPress={() => setGroundingOn((v) => !v)}
          >
            <Text style={styles.groundingToggleText}>🌐</Text>
          </Pressable>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Ask anything…"
            multiline
          />
          <Pressable
            style={[styles.sendButton, !canSend && styles.sendButtonDisabled]}
            disabled={!canSend}
            onPress={handleSend}
          >
            <Text style={styles.sendButtonText}>Send</Text>
          </Pressable>
        </View>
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
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#fef3c7',
  },
  bannerError: { backgroundColor: '#fee2e2' },
  bannerText: { fontSize: 12, color: '#333' },
  messages: { paddingVertical: 12, flexGrow: 1 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#ddd',
  },
  groundingToggle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f0f0f0',
  },
  groundingToggleOn: { backgroundColor: '#dbeafe' },
  groundingToggleText: { fontSize: 18 },
  input: {
    flex: 1,
    maxHeight: 120,
    backgroundColor: '#f0f0f0',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
  sendButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: '#2563eb',
  },
  sendButtonDisabled: { backgroundColor: '#93c5fd' },
  sendButtonText: { color: '#fff', fontWeight: '600' },
});
