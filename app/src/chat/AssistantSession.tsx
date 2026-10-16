import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Alert,
  AppState,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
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
import TraceSheet from './TraceSheet';
import { addTurnTrace, getTraceById, TurnTrace, WebSearchTrace } from '../logging/traceLogger';
import type { AssistantSessionValue } from '../llm/useAssistant';
import { isCustomModelId } from '../llm/llamaEngine';
import { buildSeed, estimatePathChars } from '../llm/seed';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { useMemoryStore } from '../store/memoryStore';
import { getPath, getSiblingIds, resolveDeepestLeaf, deleteBranch } from '../store/messageTree';
import { PERSONAS, expandSlashCommand } from '../personas';
import { getModelById, DEFAULT_MODEL_ID } from '../models/catalog';
import { buildGroundingContext, composePrompt } from '../search/grounding';
import { getMemoryDb } from '../memory/singleton';
import { createEmbedder } from '../memory/embed';
import { buildContext, slotBudgets } from '../memory/context';
import {
  checkSemanticCache,
  planTurn,
  storeSemanticReply,
  writeBackTurn,
} from '../memory/pipeline';
import { scheduleWriteBack } from '../memory/background';
import type { IntentKind } from '../memory/rewrite';
import { SEARCH_PROVIDERS } from '../search';
import { fetchPageText } from '../search/readability';
import { shareMessageFile } from '../export/exportThread';
import { pickTextAttachment } from '../attachments';
import { deleteModelFiles } from '../models/storage';
import { notifyNow } from '../notifications';
import { getCachedDraft, setCachedDraft, clearCachedDraft } from '../store/draftCache';
import { useTheme } from '../theme';
import { Icon, IconButton, type IconName } from '../ui/Icon';
import { cleanAssistantReply } from '../llm/sanitize';
import type { RootStackParamList } from '../navigation/RootNavigator';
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

/** What the reply is waiting on before its first token, shown under the typing dot. */
type TurnStatus = 'searching' | 'reading' | 'answering' | null;

const STATUS_LABEL: Record<Exclude<TurnStatus, null>, { label: string; icon: IconName }> = {
  searching: { label: 'Searching the web…', icon: 'globe-outline' },
  reading: { label: 'Reading sources…', icon: 'book-outline' },
  answering: { label: 'Answering…', icon: 'sparkles-outline' },
};

/** Stateless text embedder for recall and caches; the store guards dim mismatches. */
const pipelineEmbedder = createEmbedder();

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
  initialPendingContext,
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
  initialPendingContext?: PendingContext;
  onCompactDone: () => void;
  onRebuildSession: (request: SessionRequest) => void;
}) {
  const theme = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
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
  const [turnStatus, setTurnStatus] = useState<TurnStatus>(null);
  const [groundingOn, setGroundingOn] = useState(persona.prefersGrounding);
  const [actionSheetFor, setActionSheetFor] = useState<MessageNode | null>(null);
  const [pendingContext, setPendingContext] = useState<PendingContext | null>(
    initialPendingContext ?? null
  );
  const [searchSheet, setSearchSheet] = useState<{ query: string; results: SearchResult[] } | null>(
    null
  );
  const [searching, setSearching] = useState(false);
  const [canvas, setCanvas] = useState<{ title: string; text: string; language?: string } | null>(
    null
  );
  const [showJump, setShowJump] = useState(false);
  const [viewTrace, setViewTrace] = useState<TurnTrace | null>(null);
  const listRef = useRef<FlashListRef<MessageNode>>(null);
  const autoSentRef = useRef(false);
  const download = session.download;

  // Cancel = stop the transfer and throw away the partial file, so the next
  // attempt starts clean. Pause (below, in the banner) keeps the partial file.
  const cancelDownload = () => {
    if (!download) return;
    Alert.alert('Cancel download?', `The partly downloaded ${modelLabel} will be removed.`, [
      { text: 'Keep downloading', style: 'cancel' },
      {
        text: 'Cancel download',
        style: 'destructive',
        onPress: () => {
          download.pause();
          const config = getModelById(modelId)?.config;
          // Give the aborted transfer a moment to release its file handles.
          setTimeout(() => {
            if (config) void deleteModelFiles(config).catch(() => undefined);
          }, 500);
        },
      },
    ]);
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
    setCanvas({ title: language ? `${language} snippet` : 'Snippet', text: content, language });
  }, []);

  // Only a transfer we actually watched counts as a download: a cached model
  // also reports progress 1 when it loads, which used to fire "Download
  // complete" (and the permission prompt) on every launch.
  const sawDownloadRef = useRef(false);
  useEffect(() => {
    if (!isReady && downloadProgress > 0 && downloadProgress < 1) sawDownloadRef.current = true;
  }, [isReady, downloadProgress]);

  // First time a catalog model becomes ready, its weights are on this
  // device. Custom GGUF files are local by definition — nothing to mark.
  useEffect(() => {
    if (isReady && !readyRef.current && !isCustomModelId(modelId)) {
      markModelDownloaded(modelId);
      if (sawDownloadRef.current && AppState.currentState !== 'active') {
        void notifyNow('Download complete', `${modelLabel} is ready to chat.`);
      }
      sawDownloadRef.current = false;
    }
    readyRef.current = isReady;
  }, [isReady, markModelDownloaded, modelId, modelLabel]);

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

  const streamInto = async (text: string, assistantNodeId: string): Promise<string> => {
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
        updateMessageContent(threadId, assistantNodeId, cleanAssistantReply(accumulated));
        scrollToEnd();
      }
    });
    const finalText = cleanAssistantReply(accumulated);
    updateMessageContent(threadId, assistantNodeId, finalText);
    scrollToEnd();
    return finalText;
  };

  /**
   * Pipeline steps 1–5: plan the turn (rewrite + classify + recall), check
   * the semantic cache, ground when needed, and assemble the budgeted prompt.
   */
  const preparePrompt = async (
    text: string
  ): Promise<{
    promptText: string;
    citations?: SearchResult[];
    citationsStale?: boolean;
    semanticReply?: string;
    intent?: IntentKind;
    rewritten?: string;
    planFacts?: string[];
    planMemories?: string[];
    summaryUsed?: boolean;
    webTrace?: WebSearchTrace | null;
    ctx?: ReturnType<typeof buildContext>;
    room?: number;
  }> => {
    const db = getMemoryDb();
    const history = path.map((n) => ({ role: n.role, content: n.content }));
    const plan = await planTurn({
      text,
      history,
      db,
      embedder: pipelineEmbedder,
      sessionId: threadId,
    });

    const model = getModelById(modelId) ?? getModelById(DEFAULT_MODEL_ID)!;
    const seedTokens = Math.ceil(estimatePathChars(path) / 4);
    const room = Math.max(512, model.practicalContextTokens - seedTokens);

    const semanticHit = await checkSemanticCache({
      db,
      embedder: pipelineEmbedder,
      query: plan.rewritten,
      intent: plan.intent,
    });
    if (semanticHit) {
      return {
        promptText: '',
        semanticReply: semanticHit.reply,
        intent: plan.intent,
        rewritten: plan.rewritten,
        planFacts: plan.facts,
        planMemories: plan.memories,
        summaryUsed: !!plan.summary,
        webTrace: null,
        ctx: undefined,
        room,
      };
    }

    let citations: SearchResult[] | undefined;
    let citationsStale = false;
    let contextBlock: string | undefined;
    let searchFailed: string | undefined;

    const shouldGround = groundingArmed || plan.intent === 'web_search';
    if (shouldGround) {
      setTurnStatus('searching');
      try {
        // Every grounding char is prompt the phone must prefill before the
        // first token (~25 tok/s on a 1.2B model). The block is a ranked
        // fact sheet rather than raw page heads, so the web slot suffices.
        const webChars = slotBudgets(room).web * 4;
        const grounding = await buildGroundingContext(
          plan.rewritten,
          searchProviderId,
          apiKey,
          4,
          Math.max(800, webChars),
          {
            db: db ?? undefined,
            embedder: pipelineEmbedder,
            offline,
            onStage: () => setTurnStatus('reading'),
          }
        );
        if (grounding.contextBlock) {
          citations = grounding.results;
          citationsStale = grounding.stale;
          contextBlock = grounding.contextBlock;
        } else {
          searchFailed = grounding.error || 'no results';
        }
      } catch (e) {
        searchFailed = (e as Error).message;
      }
    }

    setTurnStatus('answering');
    // Budget the injected block (engine history already carries the seed):
    // summary + memories + web shed in drop order when room runs out.
    const ctx = buildContext({
      contextTokens: room,
      systemPrompt: persona.systemPrompt,
      pinnedFacts: [...pinnedNotes, ...plan.facts],
      recentTurns: [],
      summary: plan.summary,
      memories: plan.memories,
      webBlock: contextBlock,
    });
    const promptText = composePrompt({
      question: text,
      contextBlock: ctx.webBlock,
      pinnedNotes: ctx.pinnedFacts,
      summary: ctx.summary,
      memories: ctx.memories,
      attachment: pendingContext?.block,
      searchFailed,
    });

    const webTrace: WebSearchTrace | null = shouldGround
      ? {
          provider: searchProviderId,
          query: plan.rewritten,
          resultsCount: citations?.length ?? 0,
          stale: citationsStale,
          latencyMs: 0,
          error: searchFailed,
        }
      : null;

    return {
      promptText,
      citations,
      citationsStale,
      intent: plan.intent,
      rewritten: plan.rewritten,
      planFacts: plan.facts,
      planMemories: plan.memories,
      summaryUsed: !!plan.summary,
      webTrace,
      ctx,
      room,
    };
  };

  /** Pipeline step 6: persist the turn off the interaction path. Never blocks the UI. */
  const persistTurn = (
    userText: string,
    assistantText: string,
    intent?: IntentKind,
    rewritten?: string
  ) => {
    const db = getMemoryDb();
    if (!db) return;
    scheduleWriteBack(async () => {
      if (intent && intent !== 'web_search') {
        await storeSemanticReply({
          db,
          embedder: pipelineEmbedder,
          query: rewritten ?? userText,
          intent,
          reply: assistantText,
        });
      }
      await writeBackTurn({
        db,
        embedder: pipelineEmbedder,
        sessionId: threadId,
        userText,
        assistantText,
      });
    });
  };

  const runNewTurn = async (text: string, parentId: string | null) => {
    if (!sendMessage) return;
    setSending(true);
    setWaitingForFirstToken(true);
    let succeeded = false;
    const startTime = Date.now();
    try {
      const prep = await preparePrompt(text);

      const assistantId = addMessage(threadId, parentId, {
        role: 'assistant',
        content: '',
        citations: prep.citations,
        citationsStale: prep.citationsStale,
      });
      setStreamingMessageId(assistantId);
      let finalText: string;
      if (prep.semanticReply !== undefined) {
        // Near-duplicate of a recent answer: reuse it with no model call.
        finalText = cleanAssistantReply(prep.semanticReply);
        setWaitingForFirstToken(false);
        updateMessageContent(threadId, assistantId, finalText);
      } else {
        finalText = await streamInto(prep.promptText, assistantId);
      }
      succeeded = true;
      setPendingContext(null);
      persistTurn(text, finalText, prep.intent, prep.rewritten);

      const durationMs = Date.now() - startTime;
      const estTokens = Math.ceil(finalText.length / 4);
      addTurnTrace({
        id: assistantId,
        threadId,
        timestamp: startTime,
        originalQuery: text,
        rewrittenQuery: prep.rewritten ?? text,
        intent: prep.intent ?? 'chat',
        recalledFacts: prep.planFacts ?? [],
        recalledMemories: prep.planMemories ?? [],
        summaryUsed: prep.summaryUsed ?? false,
        webSearch: prep.webTrace ?? null,
        tokenBudget: {
          maxTokens: prep.room ?? 4096,
          systemTokens: estimatePathChars([]) / 4,
          factsTokens: (prep.ctx?.pinnedFacts.length ?? 0) * 10,
          summaryTokens: prep.ctx?.summary ? prep.ctx.summary.length / 4 : 0,
          memoriesTokens: (prep.ctx?.memories.length ?? 0) * 15,
          webTokens: prep.ctx?.webBlock ? prep.ctx.webBlock.length / 4 : 0,
          totalPromptTokens: prep.ctx?.totalTokens ?? 0,
          droppedSlots: prep.ctx?.dropped ?? [],
        },
        generation: {
          durationMs,
          tokensCount: estTokens,
          tokensPerSec: durationMs > 0 ? (estTokens / durationMs) * 1000 : 0,
          semanticCacheHit: prep.semanticReply !== undefined,
        },
        writeback: {
          messageLogged: true,
          factsLearned: [],
          summaryRolled: false,
        },
        error: null,
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      const errMsg = (e as Error).message;
      const errId = addMessage(threadId, parentId, {
        role: 'assistant',
        content: `Something went wrong: ${errMsg}`,
      });
      addTurnTrace({
        id: errId,
        threadId,
        timestamp: startTime,
        originalQuery: text,
        rewrittenQuery: text,
        intent: 'chat',
        recalledFacts: [],
        recalledMemories: [],
        summaryUsed: false,
        webSearch: null,
        tokenBudget: {
          maxTokens: 4096,
          systemTokens: 0,
          factsTokens: 0,
          summaryTokens: 0,
          memoriesTokens: 0,
          webTokens: 0,
          totalPromptTokens: 0,
          droppedSlots: [],
        },
        generation: {
          durationMs: Date.now() - startTime,
          tokensCount: 0,
          tokensPerSec: 0,
          semanticCacheHit: false,
        },
        writeback: { messageLogged: false, factsLearned: [], summaryRolled: false },
        error: errMsg,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setSending(false);
      setWaitingForFirstToken(false);
      setTurnStatus(null);
      setStreamingMessageId(null);
      scrollToEnd();
      // Checked at completion, not at send time — the user is always in the
      // app when they hit send, so the old check could never be true.
      if (succeeded && AppState.currentState !== 'active') {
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
          const { promptText, citations, citationsStale, semanticReply, intent, rewritten } =
            await preparePrompt(autoSend);
          if (citations?.length)
            setMessageCitations(threadId, targetNodeId, citations, citationsStale);
          let finalText: string;
          if (semanticReply !== undefined) {
            finalText = cleanAssistantReply(semanticReply);
            setWaitingForFirstToken(false);
            updateMessageContent(threadId, targetNodeId, finalText);
          } else {
            finalText = await streamInto(promptText, targetNodeId);
          }
          persistTurn(autoSend, finalText, intent, rewritten);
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
          setTurnStatus(null);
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
        icon: 'copy-outline',
        onPress: () => Clipboard.setStringAsync(node.content),
      },
      {
        key: 'export',
        label: 'Export message',
        icon: 'share-outline',
        onPress: () => {
          void shareMessageFile(node);
        },
      },
    ];
    if (node.role === 'user') {
      actions.push(
        {
          key: 'edit',
          label: 'Edit & resend',
          icon: 'pencil-outline',
          onPress: () => handleEdit(node),
        },
        {
          key: 'search',
          label: 'Search the web',
          icon: 'search-outline',
          onPress: () => void handleSearchWeb(node),
        }
      );
    }
    if (node.role === 'assistant') {
      actions.push({
        key: 'regenerate',
        label: 'Regenerate',
        icon: 'refresh-outline',
        onPress: () => handleRegenerate(node),
      });
    }
    const trace = getTraceById(node.id);
    if (trace || node.role === 'assistant') {
      actions.push({
        key: 'trace',
        label: 'View execution trace',
        icon: 'analytics-outline',
        onPress: () =>
          setViewTrace(
            trace ?? {
              id: node.id,
              threadId,
              timestamp: node.createdAt,
              originalQuery: node.content,
              rewrittenQuery: node.content,
              intent: 'chat',
              recalledFacts: [],
              recalledMemories: [],
              summaryUsed: false,
              webSearch: node.citations?.length
                ? {
                    provider: searchProviderId,
                    query: node.content,
                    resultsCount: node.citations.length,
                    stale: !!node.citationsStale,
                    latencyMs: 0,
                  }
                : null,
              tokenBudget: {
                maxTokens: 4096,
                systemTokens: 0,
                factsTokens: 0,
                summaryTokens: 0,
                memoriesTokens: 0,
                webTokens: 0,
                totalPromptTokens: 0,
                droppedSlots: [],
              },
              generation: {
                durationMs: 0,
                tokensCount: Math.ceil(node.content.length / 4),
                tokensPerSec: 0,
                semanticCacheHit: false,
              },
              writeback: { messageLogged: true, factsLearned: [], summaryRolled: false },
              error: null,
            }
          ),
      });
    }
    actions.push({
      key: 'delete',
      label: 'Delete from here',
      icon: 'trash-outline',
      destructive: true,
      onPress: () => handleDelete(node),
    });
    return actions;
  };

  if (!thread) return null;

  const resuming = (!!autoSend || !!targetNodeId) && !isReady && !error;
  const status = turnStatus ? STATUS_LABEL[turnStatus] : undefined;

  return (
    <>
      {!isReady && !error && (
        <DownloadBanner
          label={
            download?.paused
              ? `Download paused · ${modelLabel}`
              : downloadProgress < 1
                ? `Downloading ${modelLabel} · ${Math.round(downloadProgress * 100)}%`
                : session.phase === 'preparing'
                  ? 'Preparing chat…'
                  : resuming
                    ? `Loading ${modelLabel} to resume your chat…`
                    : `Loading ${modelLabel}…`
          }
          progress={downloadProgress}
          indeterminate={!download?.paused && downloadProgress >= 1}
        >
          {download && (download.paused || downloadProgress < 1) && (
            <View style={styles.fetchControls}>
              <IconButton
                name={download.paused ? 'play' : 'pause'}
                size={16}
                label={download.paused ? 'Resume model download' : 'Pause model download'}
                style={styles.fetchButton}
                onPress={download.paused ? download.resume : download.pause}
              />
              <IconButton
                name="close"
                size={16}
                label="Cancel model download"
                color={theme.danger}
                style={styles.fetchButton}
                onPress={cancelDownload}
              />
            </View>
          )}
        </DownloadBanner>
      )}
      {!!error && (
        <DownloadBanner
          label={`Couldn't load ${modelLabel}: ${error.message}`}
          progress={0}
          isError
        >
          <Pressable
            onPress={() => onRebuildSession({ seed: buildSeed(thread, thread.activeLeafId) })}
            style={({ pressed }) => [
              styles.retryButton,
              { borderColor: theme.border },
              pressed && { backgroundColor: theme.bgPressed },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Retry loading the model"
          >
            <Text style={[styles.retryText, { color: theme.text }]}>Retry</Text>
          </Pressable>
        </DownloadBanner>
      )}

      {path.length === 0 ? (
        <SuggestedPrompts persona={persona} onPick={handlePickSuggestion} />
      ) : (
        <View style={styles.listWrap}>
          <FlashList
            ref={listRef}
            data={path}
            keyExtractor={(m) => m.id}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const siblings = getSiblingIds(thread, item.id);
              const isAssistant = item.role === 'assistant';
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
                  onRegenerate={isAssistant && !sending ? () => handleRegenerate(item) : undefined}
                  onShare={isAssistant ? () => void shareMessageFile(item) : undefined}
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
            ListFooterComponent={
              waitingForFirstToken ? (
                <TypingIndicator label={status?.label} icon={status?.icon} />
              ) : null
            }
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
              <Icon name="arrow-down" size={18} />
            </Pressable>
          )}
        </View>
      )}

      <PromptInputBar
        value={input}
        onChangeText={handleChangeInput}
        onSubmit={handleSend}
        onStop={stop}
        onBlur={saveDraft}
        onAttach={() => void handleAttach()}
        attachmentLabel={pendingContext?.label}
        onRemoveAttachment={() => setPendingContext(null)}
        canSend={canSend}
        busy={sending}
        groundingOn={groundingArmed}
        groundingDisabled={offline}
        onToggleGrounding={() => {
          if (!offline) setGroundingOn((v) => !v);
        }}
        placeholder={isReady ? 'Ask anything' : 'Model is loading…'}
      />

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
        language={canvas?.language}
        onClose={() => setCanvas(null)}
        onUseAsContext={(label, text) => {
          setPendingContext({
            label,
            block: `Canvas text for context — ${label}:\n${text}`,
          });
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }}
      />
      <TraceSheet visible={!!viewTrace} trace={viewTrace} onClose={() => setViewTrace(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  messages: { paddingTop: 8, paddingBottom: 16 },
  listWrap: { flex: 1 },
  fetchControls: { flexDirection: 'row', gap: 2 },
  fetchButton: { width: 30, height: 30, borderRadius: 15 },
  retryButton: {
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  retryText: { fontSize: 13, fontWeight: '600' },
  jumpButton: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
