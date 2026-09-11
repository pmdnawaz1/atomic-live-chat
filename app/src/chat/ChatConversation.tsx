import React, { useState } from 'react';
import AssistantSession, { SessionRequest } from './AssistantSession';
import { useChatStore } from '../store/chatStore';
import { getPath } from '../store/messageTree';
import { SeedMessage } from '../llm/useAssistant';
import { MessageNode, SearchProviderId } from '../types';

function seedFromPath(path: MessageNode[]): SeedMessage[] {
  return path.map((n) => ({ role: n.role, content: n.content }));
}

/**
 * Thin wrapper that owns the "does the live LLM session need to be rebuilt"
 * decision. A branch jump (edit, regenerate, switching to a sibling version,
 * deleting the active branch) needs a fresh session reseeded with the new
 * path — react-native-executorch's chat session only appends, it can't
 * rewrite history in place (see docs/PHASE2_PLAN.md §1). Normal linear
 * growth (send a message, get a reply) reuses the same live session and
 * never touches this component's own state.
 *
 * `key={threadId}` on the parent's usage of this component handles the
 * "switched to a different thread" case for free (full remount, fresh
 * initial seed below); this component's own `epoch` state handles jumps
 * *within* one thread.
 */
export default function ChatConversation({
  threadId,
  searchProviderId,
  apiKey,
}: {
  threadId: string;
  searchProviderId: SearchProviderId;
  apiKey?: string;
}) {
  const thread = useChatStore((s) => s.threads.find((t) => t.id === threadId));

  const [epoch, setEpoch] = useState(0);
  const [request, setRequest] = useState<SessionRequest>(() => ({
    seed: thread ? seedFromPath(getPath(thread, thread.activeLeafId)) : [],
  }));

  if (!thread) return null;

  return (
    <AssistantSession
      key={epoch}
      threadId={threadId}
      personaId={thread.personaId}
      modelId={thread.modelId}
      seed={request.seed}
      autoSend={request.autoSend}
      targetNodeId={request.targetNodeId}
      prefillInput={request.prefillInput}
      searchProviderId={searchProviderId}
      apiKey={apiKey}
      onRebuildSession={(req) => {
        setRequest(req);
        setEpoch((e) => e + 1);
      }}
    />
  );
}
