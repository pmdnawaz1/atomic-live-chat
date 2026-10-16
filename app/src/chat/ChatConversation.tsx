import React, { useState } from 'react';
import AssistantSession, { SessionRequest } from './AssistantSession';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { useBuiltinAssistant } from '../llm/useAssistant';
import { isCustomModelId, isLlamaRnAvailable, useLlamaAssistant } from '../llm/llamaEngine';
import { buildSeed } from '../llm/seed';
import { PERSONAS } from '../personas';
import { ChatThread, SearchProviderId } from '../types';

interface HostProps {
  thread: ChatThread;
  seed: ReturnType<typeof buildSeed>;
  autoSend?: string;
  targetNodeId?: string;
  prefillInput?: string;
  searchProviderId: SearchProviderId;
  apiKey?: string;
  offline: boolean;
  compactNonce: number;
  initialPendingContext?: { label: string; block: string };
  onCompactDone: () => void;
  onRebuildSession: (request: SessionRequest) => void;
}

/** Builtin path: ExecuTorch session owned by this host, recreated per remount. */
function BuiltinHost({ thread, seed, initialPendingContext, ...rest }: HostProps) {
  const session = useBuiltinAssistant(thread.modelId, thread.personaId, seed);
  return (
    <AssistantSession
      threadId={thread.id}
      initialPendingContext={initialPendingContext}
      personaId={thread.personaId}
      modelId={thread.modelId}
      session={session}
      {...rest}
    />
  );
}

/** Fallback path: user-registered local GGUF via llama.rn. */
function LlamaHost({ thread, seed, initialPendingContext, ...rest }: HostProps) {
  const custom = useSettingsStore((s) => s.customModels.find((m) => m.id === thread.modelId));
  const persona = PERSONAS[thread.personaId];
  const session = useLlamaAssistant(
    custom?.uri ?? '',
    custom?.label ?? 'Custom model',
    persona.systemPrompt,
    seed
  );
  return (
    <AssistantSession
      threadId={thread.id}
      initialPendingContext={initialPendingContext}
      personaId={thread.personaId}
      modelId={thread.modelId}
      session={session}
      {...rest}
    />
  );
}

/**
 * Thin wrapper that owns the "does the live LLM session need to be rebuilt"
 * decision (see previous design notes in git history). A branch jump needs a
 * fresh session reseeded with the new path — neither engine can rewrite
 * history in place. Normal linear growth reuses the same live session.
 *
 * `key={threadId…}` on the parent's usage handles thread switches; this
 * component's own `epoch` state handles jumps *within* one thread. The engine
 * (ExecuTorch vs llama.rn fallback) is picked per thread by model id.
 */
export default function ChatConversation({
  threadId,
  searchProviderId,
  apiKey,
  offline,
  compactNonce,
  initialPendingContext,
  onCompactDone,
}: {
  threadId: string;
  searchProviderId: SearchProviderId;
  apiKey?: string;
  offline: boolean;
  compactNonce: number;
  initialPendingContext?: { label: string; block: string };
  onCompactDone: () => void;
}) {
  const thread = useChatStore((s) => s.threads.find((t) => t.id === threadId));

  const [epoch, setEpoch] = useState(0);
  const [request, setRequest] = useState<SessionRequest>(() => ({
    seed: thread ? buildSeed(thread, thread.activeLeafId) : [],
  }));

  if (!thread) return null;

  const onRebuildSession = (req: SessionRequest) => {
    setRequest(req);
    setEpoch((e) => e + 1);
  };

  const hostProps = {
    searchProviderId,
    apiKey,
    offline,
    compactNonce,
    onCompactDone,
    initialPendingContext,
    onRebuildSession,
    seed: request.seed,
    autoSend: request.autoSend,
    targetNodeId: request.targetNodeId,
    prefillInput: request.prefillInput,
  };

  if (isCustomModelId(thread.modelId) && isLlamaRnAvailable()) {
    return <LlamaHost key={epoch} thread={thread} {...hostProps} />;
  }
  return <BuiltinHost key={epoch} thread={thread} {...hostProps} />;
}
