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
import ReaderSheet from './ReaderSheet';
import TraceSheet from './TraceSheet';
import AttachSheet from './AttachSheet';
import AttachmentViewerSheet, { type AttachmentViewerData } from './AttachmentViewerSheet';
import {
  addTurnTrace,
  getTraceById,
  updateTurnTraceWriteback,
  TurnTrace,
  WebSearchTrace,
} from '../logging/traceLogger';
import type { AssistantSessionValue } from '../llm/useAssistant';
import type { GenerationMetrics } from '../llm/sharedEngine';
import { buildDraftPrefix, type DraftPrefix } from '../llm/speculation';
import { isDevToolsEnabled } from '../dev';
import { isCustomModelId } from '../llm/llamaEngine';
import { buildSeed, estimatePathChars } from '../llm/seed';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { useMemoryStore } from '../store/memoryStore';
import { getPath, getSiblingIds, resolveDeepestLeaf, deleteBranch } from '../store/messageTree';
import { PERSONAS, expandSlashCommand, getSlashCommandProblem } from '../personas';
import { getModelById, DEFAULT_MODEL_ID } from '../models/catalog';
import { buildGroundingContext, composePrompt } from '../search/grounding';
import { probe, probeFail } from '../logging/probes';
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
import { isAbortError, newAbortError } from '../search/fetchWithTimeout';
import { shareMessageFile } from '../export/exportThread';
import { discardStagedAttachment, pickAttachment, type AttachmentKind } from '../attachments';
import { notifyNowThenRationale } from '../notifications';
import { getCachedDraft, setCachedDraft, clearCachedDraft } from '../store/draftCache';
import { useTheme } from '../theme';
import { Icon, IconButton, type IconName } from '../ui/Icon';
import { cleanAssistantReply } from '../llm/sanitize';
import type { RootStackParamList } from '../navigation/RootNavigator';
import { MessageNode, PersonaId, SearchProviderId, SearchResult } from '../types';
import {
  buildRankedPageBlock,
  buildSnippetContextBlock,
  buildTurnTrace,
  buildWebSearchTrace,
  canStartTurn,
  citationsWithinBudget,
  compactBlockReason,
  failedTurnTraceId,
  fitAttachmentToBudget,
  formatSearchError,
  groundingBudgetChars,
  isResumingTurn,
  needsPendingContextConfirm,
  shouldGroundTurn,
  shouldStickToBottom,
  sumSlotTokens,
} from './chatLogic';

export interface SessionRequest {
  seed: ReturnType<typeof buildSeed>;
  autoSend?: string;
  targetNodeId?: string;
  prefillInput?: string;
}

export interface PendingContext {
  label: string;
  block: string;
  /** File kind when staged from the attachment picker (absent for page/canvas context). */
  kind?: AttachmentKind;
  /** Persisted file + thumbnail URIs (picker attachments only). */
  file?: string;
  thumb?: string;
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
  prefillKey,
  searchProviderId,
  apiKey,
  offline,
  compactNonce,
  pendingContext,
  onPendingContextChange,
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
  /** Changes whenever a new prefill is pushed in, so the same text can be sent twice. */
  prefillKey?: number;
  searchProviderId: SearchProviderId;
  apiKey?: string;
  offline: boolean;
  compactNonce: number;
  /** Staged attachment/page/canvas context, owned by ChatConversation so it survives rebuilds. */
  pendingContext: PendingContext | null;
  onPendingContextChange: (next: PendingContext | null) => void;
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
  const { isReady, error, downloadProgress, sendMessage, stop, modelLabel, classify } = session;

  const [input, setInput] = useState(prefillInput ?? getCachedDraft(threadId) ?? draft ?? '');
  // A prefill that arrives while the composer is already mounted (the debug
  // lab pushes a question into the chat) must land in the input, not only in
  // the initial state. The key changes per push, so the same question can be
  // sent again.
  const lastPrefillKey = useRef(prefillKey);
  useEffect(() => {
    if (prefillInput && prefillKey !== lastPrefillKey.current) {
      lastPrefillKey.current = prefillKey;
      setInput(prefillInput);
    }
  }, [prefillInput, prefillKey]);
  const [sending, setSending] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [waitingForFirstToken, setWaitingForFirstToken] = useState(false);
  const [turnStatus, setTurnStatus] = useState<TurnStatus>(null);
  const [groundingOn, setGroundingOn] = useState(persona.prefersGrounding);
  // Set when the globe is switched on with a draft ready: the next send
  // searches even when the turn classifies as plain chat. Consumed per send.
  const [forceNextSearch, setForceNextSearch] = useState(false);
  const [actionSheetFor, setActionSheetFor] = useState<MessageNode | null>(null);
  const [searchSheet, setSearchSheet] = useState<{
    query: string;
    results: SearchResult[];
    error?: string;
  } | null>(null);
  const [searching, setSearching] = useState(false);
  const [canvas, setCanvas] = useState<{ title: string; text: string; language?: string } | null>(
    null
  );
  const [reader, setReader] = useState<{ title: string; text: string } | null>(null);
  const [viewer, setViewer] = useState<AttachmentViewerData | null>(null);
  const [showJump, setShowJump] = useState(false);
  const [viewTrace, setViewTrace] = useState<TurnTrace | null>(null);
  const [attachSheetOpen, setAttachSheetOpen] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const listRef = useRef<FlashListRef<MessageNode>>(null);
  const autoSentRef = useRef(false);
  const download = session.download;

  // Cancel = stop the transfer and throw away the partial file, so the next
  // attempt starts clean. Pause (below, in the banner) keeps the partial file.
  // The engine primitive reaps partials only (never complete weights) once
  // the abort lands — no fixed sleep, no race with a quick resume.
  const cancelDownload = () => {
    if (!download) return;
    Alert.alert('Cancel download?', `The partly downloaded ${modelLabel} will be removed.`, [
      { text: 'Keep downloading', style: 'cancel' },
      {
        text: 'Cancel download',
        style: 'destructive',
        onPress: () => {
          void download.cancel().catch(() => undefined);
        },
      },
    ]);
  };
  const readyRef = useRef(isReady);
  const draftRef = useRef(input);
  const compactHandledRef = useRef(0);
  // Synchronous turn guard: rapid taps can re-enter before `sending` state flips.
  const sendingRef = useRef(false);
  // Set by Stop so a turn stuck in search/prepare aborts instead of generating.
  const stopRequestedRef = useRef(false);
  // Fresh per turn: aborting it rejects in-flight search/page fetches at once.
  const abortRef = useRef<AbortController | null>(null);
  // Last failed turn, for the inline retry banner (no error node is persisted).
  const [failedTurn, setFailedTurn] = useState<{
    text: string;
    parentId: string | null;
    regen: boolean;
  } | null>(null);
  // Auto-scroll sticks only while the user is near the bottom of the list.
  const stickToBottomRef = useRef(true);

  const path = thread ? getPath(thread, thread.activeLeafId) : [];
  const groundingArmed = groundingOn && !offline;

  const scrollToEnd = (force = false) => {
    if (!force && !stickToBottomRef.current) return;
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    stickToBottomRef.current = shouldStickToBottom(distanceFromBottom);
    setShowJump(!stickToBottomRef.current);
  };

  const handleStop = useCallback(() => {
    probe('chat.stop');
    abortRef.current?.abort();
    stopRequestedRef.current = true;
    stop?.();
  }, [stop]);

  const openUrl = useCallback(
    (url: string) => {
      navigation.navigate('Browser', { url });
    },
    [navigation]
  );

  const openCanvas = useCallback((content: string, language?: string) => {
    Haptics.selectionAsync();
    probe('chat.canvas-open', true, language ?? 'text');
    setCanvas({ title: language ? `${language} snippet` : 'Snippet', text: content, language });
  }, []);

  const openReader = useCallback((title: string, content: string) => {
    Haptics.selectionAsync();
    probe('chat.reader-open');
    setReader({ title, text: content });
  }, []);

  const openAttachment = useCallback(
    (a: NonNullable<MessageNode['attachment']>, view: 'file' | 'text') => {
      if (view === 'file' && (a.kind === 'image' || a.kind === 'pdf') && a.file) {
        Haptics.selectionAsync();
        probe('chat.reader-open', true, `viewer:${a.kind}`);
        setViewer(
          a.kind === 'image'
            ? { kind: 'image', title: a.label, uri: a.file }
            : { kind: 'pdf', title: a.label, fileUri: a.file }
        );
        return;
      }
      openReader(a.label, a.block);
    },
    [openReader]
  );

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
        void notifyNowThenRationale('Download complete', `${modelLabel} is ready to chat.`);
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

  const streamInto = async (
    text: string,
    assistantNodeId: string,
    draft?: DraftPrefix | null
  ): Promise<{ text: string; metrics: GenerationMetrics | null }> => {
    let accumulated = '';
    let lastFlush = 0;
    const metrics = await sendMessage!(
      text,
      (token) => {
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
      },
      draft ?? undefined
    );
    const finalText = cleanAssistantReply(accumulated);
    updateMessageContent(threadId, assistantNodeId, finalText);
    scrollToEnd();
    return { text: finalText, metrics: metrics ?? null };
  };

  /**
   * Pipeline steps 1–5: plan the turn (rewrite + classify + recall), check
   * the semantic cache, ground when needed, and assemble the budgeted prompt.
   */
  const preparePrompt = async (
    text: string,
    forcedSearch = false,
    signal?: AbortSignal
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
    draft?: ReturnType<typeof buildDraftPrefix> | null;
  }> => {
    const db = getMemoryDb();
    const history = path.map((n) => ({ role: n.role, content: n.content }));
    const plan = await planTurn({
      text,
      history,
      db,
      embedder: pipelineEmbedder,
      sessionId: threadId,
      // Absent until the engine is ready (or on engines without one-shot
      // support) — planTurn then runs rules-only, by design.
      llmClassify: classify,
    });
    // Stopped while planning (e.g. during the one-shot classify call): exit
    // before spending anything on search or generation.
    if (signal?.aborted) throw newAbortError('Turn stopped');

    const model = getModelById(modelId) ?? getModelById(DEFAULT_MODEL_ID)!;
    const seedTokens = Math.ceil(estimatePathChars(path) / 4);
    const room = Math.max(512, model.practicalContextTokens - seedTokens);

    // Armed + needed: the toggle alone must not search every turn, and
    // intent alone must never search while the toggle is off.
    const shouldGround = shouldGroundTurn(groundingArmed, plan.intent ?? 'chat', forcedSearch);
    // A grounded turn always searches: a cached citation-less reply must not
    // stand in for live results. Ungrounded turns may take the fast path.
    const semanticHit = shouldGround
      ? undefined
      : await checkSemanticCache({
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
    let citationsSnippetOnly = false;
    let contextBlock: string | undefined;
    let searchFailed: string | undefined;
    let webStart = 0;
    let webEnd = 0;

    if (shouldGround) {
      setTurnStatus('searching');
      webStart = Date.now();
      try {
        // Every grounding char is prompt the phone must prefill before the
        // first token (~25 tok/s on a 1.2B model). The block is a ranked
        // fact sheet rather than raw page heads, sized to the web slot.
        const grounding = await buildGroundingContext(
          plan.rewritten,
          searchProviderId,
          apiKey,
          4,
          groundingBudgetChars(room),
          {
            db: db ?? undefined,
            embedder: pipelineEmbedder,
            offline,
            signal,
            onStage: () => setTurnStatus('reading'),
          }
        );
        if (grounding.contextBlock) {
          probe('search.grounding', true, searchProviderId);
          citations = grounding.results;
          citationsStale = grounding.stale;
          citationsSnippetOnly = grounding.snippetOnly;
          contextBlock = grounding.contextBlock;
        } else {
          searchFailed = grounding.error || 'no results';
          probe('search.grounding', false, searchFailed);
        }
      } catch (e) {
        // User stop: propagate so the turn exits silently instead of
        // recording a failure or streaming a reply nobody asked for.
        if (isAbortError(e)) throw e;
        searchFailed = (e as Error).message;
      } finally {
        webEnd = Date.now();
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
    // The model never saw a dropped web slot, so its citations must go too.
    citations = citationsWithinBudget(citations, ctx.webBlock);
    if (!citations) {
      citationsStale = false;
      citationsSnippetOnly = false;
    }
    const promptText = composePrompt({
      question: text,
      contextBlock: ctx.webBlock,
      pinnedNotes: ctx.pinnedFacts,
      summary: ctx.summary,
      memories: ctx.memories,
      attachment: fitAttachmentToBudget(
        pendingContext?.block,
        ctx.totalTokens,
        slotBudgets(room).cap
      ),
      searchFailed,
      stale: citationsStale,
    });

    // Speculation lite: dev builds only for now. The draft is built from text
    // already on the device (assistant turns, web passage, pinned facts) and
    // is verified by the engine before any of it reaches the reply.
    const draft = isDevToolsEnabled()
      ? buildDraftPrefix({
          query: plan.rewritten,
          history,
          webBlock: ctx.webBlock,
          facts: [...pinnedNotes, ...plan.facts],
        })
      : null;

    const webTrace: WebSearchTrace | null = shouldGround
      ? buildWebSearchTrace({
          provider: searchProviderId,
          query: plan.rewritten,
          resultsCount: citations?.length ?? 0,
          stale: citationsStale,
          snippetOnly: citationsSnippetOnly,
          startedAt: webStart,
          endedAt: webEnd,
          error: searchFailed,
        })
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
      draft,
    };
  };

  /**
   * Model summarizer for rolling summaries: one background generation,
   * accumulated. It only runs while the model is loaded and idle — otherwise
   * it throws and `summarizeAsync` falls back to the extractive summary, so a
   * busy or missing model never breaks the turn or delays a reply.
   */
  const llmSummarize = useCallback(
    async (prompt: string): Promise<string> => {
      if (!sendMessage || !isReady || sendingRef.current) {
        throw new Error('model unavailable for summary');
      }
      let acc = '';
      await sendMessage(prompt, (token) => {
        acc += token;
      });
      return acc;
    },
    [sendMessage, isReady]
  );

  /** Pipeline step 6: persist the turn off the interaction path. Never blocks the UI. */
  const persistTurn = (
    userText: string,
    assistantText: string,
    intent?: IntentKind,
    rewritten?: string,
    traceId?: string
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
      const res = await writeBackTurn({
        db,
        embedder: pipelineEmbedder,
        sessionId: threadId,
        userText,
        assistantText,
        llmSummarize,
      });
      // The trace was written before this background task ran: patch its
      // writeback section with what actually happened.
      if (traceId) {
        updateTurnTraceWriteback(traceId, {
          messageLogged: true,
          factsLearned: res.learned.map((f) => `${f.key}: ${f.value}`),
          summaryRolled: res.rolledSummary,
        });
      }
    });
  };

  /** Regen persistence: the user turn is already logged — persist the new reply only. */
  const persistRegeneratedReply = (assistantText: string, traceId?: string) => {
    const db = getMemoryDb();
    if (!db) return;
    scheduleWriteBack(async () => {
      const res = await writeBackTurn({
        db,
        embedder: pipelineEmbedder,
        sessionId: threadId,
        userText: '',
        assistantText,
        llmSummarize,
        skipUserSide: true,
      });
      if (traceId) {
        updateTurnTraceWriteback(traceId, {
          messageLogged: true,
          factsLearned: res.learned.map((f) => `${f.key}: ${f.value}`),
          summaryRolled: res.rolledSummary,
        });
      }
    });
  };

  const runNewTurn = async (text: string, parentId: string | null) => {
    if (!sendMessage || sendingRef.current) return;
    sendingRef.current = true;
    stopRequestedRef.current = false;
    setFailedTurn(null);
    setSending(true);
    setWaitingForFirstToken(true);
    let succeeded = false;
    const startTime = Date.now();
    try {
      const forcedSearch = forceNextSearch;
      setForceNextSearch(false);
      const turnAbort = new AbortController();
      abortRef.current = turnAbort;
      const prep = await preparePrompt(text, forcedSearch, turnAbort.signal);
      // Stop during search/prepare: abort before creating a node or generating.
      if (stopRequestedRef.current) return;

      const assistantId = addMessage(threadId, parentId, {
        role: 'assistant',
        content: '',
        citations: prep.citations,
        citationsStale: prep.citationsStale,
        // Same staged context the reply was grounded on: surfaces in Sources.
        attachment: pendingContext ?? undefined,
      });
      setStreamingMessageId(assistantId);
      let finalText: string;
      let genMetrics: GenerationMetrics | null = null;
      if (prep.semanticReply !== undefined) {
        // Near-duplicate of a recent answer: reuse it with no model call.
        finalText = cleanAssistantReply(prep.semanticReply);
        setWaitingForFirstToken(false);
        updateMessageContent(threadId, assistantId, finalText);
      } else {
        const streamed = await streamInto(prep.promptText, assistantId, prep.draft ?? undefined);
        finalText = streamed.text;
        genMetrics = streamed.metrics;
      }
      succeeded = true;
      onPendingContextChange(null);
      persistTurn(text, finalText, prep.intent, prep.rewritten, assistantId);

      const durationMs = Date.now() - startTime;
      const estTokens = Math.ceil(finalText.length / 4);
      probe('chat.stream-done', true, `${estTokens} tok`);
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
          systemTokens: (prep.ctx?.systemPrompt.length ?? 0) / 4,
          factsTokens: sumSlotTokens(prep.ctx?.pinnedFacts),
          summaryTokens: prep.ctx?.summary ? prep.ctx.summary.length / 4 : 0,
          memoriesTokens: sumSlotTokens(prep.ctx?.memories),
          webTokens: prep.ctx?.webBlock ? prep.ctx.webBlock.length / 4 : 0,
          totalPromptTokens: prep.ctx?.totalTokens ?? 0,
          droppedSlots: prep.ctx?.dropped ?? [],
        },
        generation: {
          durationMs,
          tokensCount: estTokens,
          tokensPerSec: durationMs > 0 ? (estTokens / durationMs) * 1000 : 0,
          semanticCacheHit: prep.semanticReply !== undefined,
          prefillMs: genMetrics?.prefillMs,
          timeToFirstTokenMs: genMetrics?.timeToFirstTokenMs,
          modelLoadMs: genMetrics?.modelLoadMs,
          speculation: genMetrics?.speculation,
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
      // User pressed Stop: silent exit, finally still resets the UI.
      if (isAbortError(e)) return;
      const errMsg = (e as Error).message;
      probeFail('chat.stream-done', e);
      // No error node: "Something went wrong" text must not reseed future turns.
      setFailedTurn({ text, parentId, regen: false });
      addTurnTrace({
        id: failedTurnTraceId(threadId, startTime),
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
      sendingRef.current = false;
      setSending(false);
      setWaitingForFirstToken(false);
      setTurnStatus(null);
      setStreamingMessageId(null);
      scrollToEnd();
      // Checked at completion, not at send time — the user is always in the
      // app when they hit send, so the old check could never be true.
      if (succeeded && AppState.currentState !== 'active') {
        void notifyNowThenRationale('Response ready', 'Your reply finished generating.');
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
        sendingRef.current = true;
        stopRequestedRef.current = false;
        const turnAbort = new AbortController();
        abortRef.current = turnAbort;
        setFailedTurn(null);
        setSending(true);
        setWaitingForFirstToken(true);
        setStreamingMessageId(targetNodeId);
        const startTime = Date.now();
        try {
          const {
            promptText,
            citations,
            citationsStale,
            semanticReply,
            intent,
            rewritten,
            planFacts,
            planMemories,
            summaryUsed,
            webTrace,
            ctx,
            room,
            draft: regenDraft,
          } = await preparePrompt(autoSend, false, turnAbort.signal);
          if (stopRequestedRef.current) {
            deleteBranchAction(threadId, targetNodeId);
            return;
          }
          if (citations?.length)
            setMessageCitations(threadId, targetNodeId, citations, citationsStale);
          let finalText: string;
          let regenMetrics: GenerationMetrics | null = null;
          if (semanticReply !== undefined) {
            finalText = cleanAssistantReply(semanticReply);
            setWaitingForFirstToken(false);
            updateMessageContent(threadId, targetNodeId, finalText);
          } else {
            const streamed = await streamInto(promptText, targetNodeId, regenDraft ?? undefined);
            finalText = streamed.text;
            regenMetrics = streamed.metrics;
          }
          persistRegeneratedReply(finalText, targetNodeId);
          addTurnTrace(
            buildTurnTrace({
              id: targetNodeId,
              threadId,
              timestamp: startTime,
              durationMs: Date.now() - startTime,
              originalQuery: autoSend,
              rewrittenQuery: rewritten ?? autoSend,
              intent: intent ?? 'chat',
              recalledFacts: planFacts ?? [],
              recalledMemories: planMemories ?? [],
              summaryUsed: summaryUsed ?? false,
              webSearch: webTrace ?? null,
              room: room ?? 4096,
              systemTokens: (ctx?.systemPrompt.length ?? 0) / 4,
              ctx,
              finalText,
              semanticCacheHit: semanticReply !== undefined,
              prefillMs: regenMetrics?.prefillMs,
              timeToFirstTokenMs: regenMetrics?.timeToFirstTokenMs,
              modelLoadMs: regenMetrics?.modelLoadMs,
              speculation: regenMetrics?.speculation,
            })
          );
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (e) {
          // User pressed Stop: drop the empty husk and exit silently.
          if (isAbortError(e)) {
            deleteBranchAction(threadId, targetNodeId);
            return;
          }
          const errMsg = (e as Error).message;
          probeFail('chat.stream-done', e);
          // Drop the empty target node so error text never reseeds future turns.
          const failedNodes = useChatStore.getState().threads.find((t) => t.id === threadId)?.nodes;
          const userNodeId = failedNodes?.[targetNodeId]?.parentId ?? null;
          deleteBranchAction(threadId, targetNodeId);
          setFailedTurn({ text: autoSend, parentId: userNodeId, regen: true });
          addTurnTrace({
            id: failedTurnTraceId(threadId, startTime),
            threadId,
            timestamp: startTime,
            originalQuery: autoSend,
            rewrittenQuery: autoSend,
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
          sendingRef.current = false;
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
        const sender = sendMessage;
        const blocked = compactBlockReason({
          ready: !!sender,
          sending,
          pathLength: path.length,
        });
        if (blocked || !sender) {
          Alert.alert(
            blocked === 'busy' ? 'Still working' : 'Nothing to compact yet',
            blocked === 'busy'
              ? 'Wait for the current reply to finish before compacting.'
              : 'This chat is too short to summarize.'
          );
          onCompactDone();
          return;
        }
        sendingRef.current = true;
        setSending(true);
        try {
          const transcript = path
            .slice(-30)
            .map((n) => `${n.role}: ${n.content}`)
            .join('\n\n')
            .slice(-8000);
          let acc = '';
          await sender(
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
          Alert.alert(
            'Compact failed',
            'Could not summarize this chat. Your history is unchanged.'
          );
        } finally {
          sendingRef.current = false;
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
    if (sendingRef.current) return;
    probe('chat.send');
    const problem = getSlashCommandProblem(input.trim());
    if (problem) {
      Alert.alert('Slash command needs text', problem.hint);
      return;
    }
    const text = expandSlashCommand(input.trim());
    if (!text || !thread) return;
    setInput('');
    draftRef.current = '';
    clearDraft(threadId);
    clearCachedDraft(threadId);
    const userId = addMessage(threadId, thread.activeLeafId, {
      role: 'user',
      content: text,
      attachment: pendingContext ?? undefined,
    });
    scrollToEnd(true);
    await runNewTurn(text, userId);
  };

  const handlePickSuggestion = (prompt: string) => {
    if (!thread) return;
    probe('chat.suggestion-pick', true, prompt.slice(0, 60));
    if (!canStartTurn(isReady, sendingRef.current)) {
      // Before the model loads there is nothing to answer yet: keep the
      // prompt in the composer instead of orphaning a user message.
      if (!isReady) handleChangeInput(prompt);
      return;
    }
    clearCachedDraft(threadId);
    const userId = addMessage(threadId, thread.activeLeafId, {
      role: 'user',
      content: prompt,
      attachment: pendingContext ?? undefined,
    });
    scrollToEnd(true);
    void runNewTurn(prompt, userId);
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
    if (!thread || !node.parentId || sending) return;
    probe('chat.regenerate');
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
      if (!thread || sendingRef.current) return;
      probe('chat.version-nav');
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

  const handleRetryFailedTurn = () => {
    const failed = failedTurn;
    if (!failed || !thread || sendingRef.current) return;
    setFailedTurn(null);
    if (failed.regen) {
      const userNode = failed.parentId ? thread.nodes[failed.parentId] : undefined;
      if (!userNode) return;
      const newAssistantId = addMessage(threadId, userNode.id, { role: 'assistant', content: '' });
      onRebuildSession({
        seed: buildSeed(thread, userNode.parentId),
        autoSend: userNode.content,
        targetNodeId: newAssistantId,
      });
    } else {
      void runNewTurn(failed.text, failed.parentId);
    }
  };

  const handleDelete = (node: MessageNode) => {
    if (!thread) return;
    const result = deleteBranch(thread, node.id);
    deleteBranchAction(threadId, node.id);
    if (result.activeLeafId !== thread.activeLeafId) {
      onRebuildSession({ seed: buildSeed(thread, result.activeLeafId) });
    }
  };

  const runSearch = async (query: string) => {
    probe('chat.search-sheet', true, query.slice(0, 60));
    setSearchSheet({ query, results: [] });
    setSearching(true);
    try {
      const provider = SEARCH_PROVIDERS[searchProviderId];
      const results = await provider.search(query, apiKey);
      probe('search.grounding', true, `${results.length} results`);
      setSearchSheet({ query, results });
    } catch (e) {
      probeFail('search.grounding', e);
      setSearchSheet({ query, results: [], error: formatSearchError(e) });
    } finally {
      setSearching(false);
    }
  };

  const handleSearchWeb = async (node: MessageNode) => {
    await runSearch(node.content);
  };

  // Staged context is never silently discarded: replacing it needs a tap.
  const applyPendingContext = (next: PendingContext) => {
    const current = pendingContext;
    if (needsPendingContextConfirm(current)) {
      Alert.alert('Replace staged context?', `"${current!.label}" is already attached.`, [
        { text: 'Keep existing', style: 'cancel' },
        {
          text: 'Replace',
          onPress: () => {
            if (current) discardStagedAttachment(current);
            onPendingContextChange(next);
          },
        },
      ]);
    } else {
      onPendingContextChange(next);
    }
  };

  const handleAttach = async (kind: AttachmentKind) => {
    if (attaching) return;
    setAttaching(true);
    try {
      const attachment = await pickAttachment(kind);
      if (attachment) {
        applyPendingContext(attachment);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } finally {
      setAttaching(false);
    }
  };

  const handleUseAsContext = async (result: SearchResult) => {
    const query = searchSheet?.query ?? result.title;
    setSearchSheet(null);
    try {
      // Rank the page's passages against the search query: the raw head is
      // mostly navigation and banners.
      const page = await fetchPageText(result.url, 12000);
      applyPendingContext(buildRankedPageBlock(result, page, query, 2000));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      applyPendingContext(buildSnippetContextBlock(result));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert(
        'Could not read the full page',
        `Using the search snippet instead. (${formatSearchError(e)})`
      );
    }
  };

  const buildActions = (node: MessageNode): MessageAction[] => {
    const actions: MessageAction[] = [
      {
        key: 'copy',
        label: 'Copy',
        icon: 'copy-outline',
        onPress: () => {
          probe('chat.copy');
          void Clipboard.setStringAsync(node.content);
        },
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
    if (node.role === 'assistant' && !sending) {
      actions.push({
        key: 'regenerate',
        label: 'Regenerate',
        icon: 'refresh-outline',
        onPress: () => handleRegenerate(node),
      });
    }
    const trace = getTraceById(node.id);
    if (trace) {
      actions.push({
        key: 'trace',
        label: 'View execution trace',
        icon: 'analytics-outline',
        onPress: () => {
          probe('chat.trace-view');
          setViewTrace(trace);
        },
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

  const resuming = isResumingTurn({ autoSend, targetNodeId, isReady, error });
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
              const attachment = item.attachment;
              return (
                <MessageBubble
                  message={item}
                  // First token flips waiting off: before that the footer's
                  // indicator owns the "working" state, so the bubble must not
                  // pulse a second dot through the whole prefill.
                  isStreaming={item.id === streamingMessageId && !waitingForFirstToken}
                  onLongPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    setActionSheetFor(item);
                  }}
                  onOpenUrl={openUrl}
                  onOpenCanvas={openCanvas}
                  onOpenReader={isAssistant ? () => openReader('Reader', item.content) : undefined}
                  onOpenAttachment={attachment?.block ? openAttachment : undefined}
                  onRegenerate={isAssistant && !sending ? () => handleRegenerate(item) : undefined}
                  onShare={
                    isAssistant
                      ? () => {
                          probe('chat.share-message');
                          void shareMessageFile(item);
                        }
                      : undefined
                  }
                  versionIndex={siblings.length > 1 ? siblings.indexOf(item.id) : undefined}
                  versionCount={siblings.length > 1 ? siblings.length : undefined}
                  onPrevVersion={sending ? undefined : () => handleSwitchSibling(item, -1)}
                  onNextVersion={sending ? undefined : () => handleSwitchSibling(item, 1)}
                />
              );
            }}
            contentContainerStyle={styles.messages}
            onContentSizeChange={() => scrollToEnd()}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            ListFooterComponent={
              waitingForFirstToken || resuming ? (
                <TypingIndicator
                  label={waitingForFirstToken ? status?.label : `Loading ${modelLabel}…`}
                  icon={waitingForFirstToken ? status?.icon : undefined}
                  showElapsed
                />
              ) : null
            }
          />
          {showJump && !waitingForFirstToken && !resuming && (
            <Pressable
              style={[
                styles.jumpButton,
                { backgroundColor: theme.bgElevated, borderColor: theme.border },
              ]}
              onPress={() => scrollToEnd(true)}
              accessibilityRole="button"
              accessibilityLabel="Jump to latest message"
            >
              <Icon name="arrow-down" size={18} />
            </Pressable>
          )}
        </View>
      )}

      {failedTurn && !sending && (
        <View
          style={[
            styles.failedBanner,
            { backgroundColor: theme.bgInput, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.failedText, { color: theme.text }]} numberOfLines={2}>
            Couldn&apos;t generate a reply.
          </Text>
          <Pressable
            onPress={handleRetryFailedTurn}
            style={({ pressed }) => [
              styles.retryButton,
              { borderColor: theme.border },
              pressed && { backgroundColor: theme.bgPressed },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Retry the failed reply"
          >
            <Text style={[styles.retryText, { color: theme.text }]}>Retry</Text>
          </Pressable>
          <Pressable
            onPress={() => setFailedTurn(null)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Dismiss the failed reply"
          >
            <Text style={[styles.retryText, { color: theme.textMuted }]}>Dismiss</Text>
          </Pressable>
        </View>
      )}

      <PromptInputBar
        value={input}
        onChangeText={handleChangeInput}
        onSubmit={handleSend}
        onStop={handleStop}
        onBlur={saveDraft}
        onAttach={() => setAttachSheetOpen(true)}
        attaching={attaching}
        attachmentLabel={pendingContext?.label}
        onRemoveAttachment={() => {
          const staged = pendingContext;
          onPendingContextChange(null);
          if (staged) discardStagedAttachment(staged);
        }}
        canSend={canSend}
        busy={sending}
        groundingOn={groundingArmed}
        groundingDisabled={offline}
        onToggleGrounding={() => {
          if (offline) return;
          if (!groundingOn && input.trim()) setForceNextSearch(true);
          setGroundingOn((v) => !v);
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
        error={searchSheet?.error}
        onRetry={searchSheet ? () => void runSearch(searchSheet.query) : undefined}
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
          applyPendingContext({ label, block: `Canvas text for context — ${label}:\n${text}` });
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }}
      />
      <ReaderSheet
        visible={!!reader}
        title={reader?.title ?? 'Reader'}
        text={reader?.text ?? ''}
        onClose={() => setReader(null)}
      />
      <AttachmentViewerSheet visible={!!viewer} onClose={() => setViewer(null)} data={viewer} />
      <TraceSheet visible={!!viewTrace} trace={viewTrace} onClose={() => setViewTrace(null)} />
      <AttachSheet
        visible={attachSheetOpen}
        onClose={() => setAttachSheetOpen(false)}
        onPick={(kind) => void handleAttach(kind)}
      />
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
  failedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  failedText: { flex: 1, fontSize: 13 },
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
