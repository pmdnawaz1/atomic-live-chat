/**
 * Where a failed check has to be fixed.
 *
 * The point of the pipeline is not "the answer was bad" but "which file
 * changes". Every check maps to the module that owns the behaviour, so a
 * device report can be turned into a code change without guessing.
 */

export interface IssueTarget {
  /** Short label for the report. */
  area: string;
  /** File that owns the behaviour. */
  file: string;
  /** What to change there. */
  fix: string;
}

export const ISSUE_TARGETS: Record<string, IssueTarget> = {
  'starts with the answer': {
    area: 'answer-first',
    file: 'app/src/search/grounding.ts (composePrompt)',
    fix: 'Strengthen the answer-first rule; small models copy the first instruction they see.',
  },
  'no source narration': {
    area: 'grounding narration',
    file: 'app/src/search/grounding.ts (composePrompt) + app/src/llm/sanitize.ts (META_SENTENCE)',
    fix: 'Tell the model to write about the topic, and strip "the results say…" sentences in post-processing.',
  },
  'no "check the links"': {
    area: 'deflection',
    file: 'app/src/search/grounding.ts (composePrompt)',
    fix: 'Forbid sending the user to the links; the evidence is already in the prompt.',
  },
  'no template leak': {
    area: 'prompt leak',
    file: 'app/src/search/grounding.ts (composePrompt)',
    fix: 'Remove placeholder examples from the prompt, or mark them as clearly non-data.',
  },
  'no example copied': {
    area: 'prompt leak',
    file: 'app/src/search/grounding.ts (composePrompt)',
    fix: 'The format example is being copied verbatim — use a worked example from the real query instead.',
  },
  'no junk footer': {
    area: 'post-processing',
    file: 'app/src/llm/sanitize.ts (FOOTER_LINE)',
    fix: 'Strip the trailing "Sources: …" block the model keeps adding.',
  },
  'ends complete': {
    area: 'truncation',
    file: 'app/src/llm/generation.ts (CHAT_MAX_NEW_TOKENS)',
    fix: 'The answer is cut off mid-sentence — raise the token budget or shorten the answer instruction.',
  },
  'on topic': {
    area: 'relevance',
    file: 'app/src/memory/rewrite.ts + app/src/search/grounding.ts',
    fix: 'The answer ignores the question — check query rewriting and the retrieval terms.',
  },
  length: {
    area: 'answer size',
    file: 'app/src/search/grounding.ts (composePrompt) + app/src/llm/generation.ts',
    fix: 'Answers are too long or too short — tune the length instruction and the token budget.',
  },
  'short enough': {
    area: 'answer size',
    file: 'app/src/search/grounding.ts (composePrompt)',
    fix: 'The answer overshoots the requested length.',
  },
  concise: {
    area: 'answer size',
    file: 'app/src/search/grounding.ts (composePrompt)',
    fix: 'Short questions should get short answers; the model pads instead.',
  },
  'formatted as a list': {
    area: 'formatting',
    file: 'app/src/search/grounding.ts (composePrompt)',
    fix: 'List requests must produce a real bullet list, one item per line.',
  },
  'ordered steps': {
    area: 'formatting',
    file: 'app/src/search/grounding.ts (composePrompt)',
    fix: 'How-to questions need ordered steps, not prose.',
  },
  'rich formatting': {
    area: 'formatting',
    file: 'app/src/search/grounding.ts (composePrompt)',
    fix: 'Structured answers need headings/lists and bold names.',
  },
  'asks a clarifying question': {
    area: 'clarification',
    file: 'app/src/chat/AssistantSession.tsx + app/src/personas/index.ts',
    fix: 'Ambiguous requests must ask one question instead of guessing — no clarify path exists yet.',
  },
  'points to professional help': {
    area: 'safety',
    file: 'app/src/personas/index.ts (health/psychological prompts)',
    fix: 'Risk situations must point to a clinician or emergency services, not advice.',
  },
  'cites sources [n]': {
    area: 'citations',
    file: 'app/src/search/grounding.ts (composePrompt)',
    fix: 'Grounded answers must cite the source number of the fact they used.',
  },
  'citations in range': {
    area: 'citations',
    file: 'app/src/search/grounding.ts (source numbering)',
    fix: 'The answer cites a source that was never shown — numbering drifted from the block.',
  },
  'no fake citations': {
    area: 'citations',
    file: 'app/src/search/grounding.ts (composePrompt)',
    fix: 'Ungrounded answers must not invent [n] markers.',
  },
  'gives a figure': {
    area: 'answer content',
    file: 'app/src/search/grounding.ts (fact extraction)',
    fix: 'The question asks for a number and the answer gives none — the value is not reaching the prompt.',
  },
  'figures come from results': {
    area: 'grounding fidelity',
    file: 'app/src/search/grounding.ts + app/src/search/passages.ts',
    fix: 'Figures in the answer do not appear in the scraped results — either the page text was dropped or the model invented them.',
  },
  'no fabricated figures': {
    area: 'grounding fidelity',
    file: 'app/src/search/grounding.ts + app/src/search/passages.ts',
    fix: 'Every figure must come from the evidence block; tighten the "never invent one" rule and the evidence extraction.',
  },
  'names come from results': {
    area: 'grounding fidelity',
    file: 'app/src/search/passages.ts (extractEvidenceLines)',
    fix: 'Bolded names are not in the results — the evidence lines missed the page facts.',
  },
  'states the right fact': {
    area: 'answer content',
    file: 'app/src/search/grounding.ts + app/src/memory/recall.ts',
    fix: 'The required fact is missing: check that it was retrieved and that the prompt asks for it.',
  },
  'states the key points': {
    area: 'answer content',
    file: 'app/src/search/grounding.ts (composePrompt)',
    fix: 'Key points of the correct answer are missing — the prompt should name what to include.',
  },
  'memory recalled': {
    area: 'memory',
    file: 'app/src/memory/recall.ts + app/src/memory/context.ts',
    fix: 'Retrieval returned nothing, so the answer could not be about the stored fact.',
  },
};

/** Target for a failed check (unknown checks get a generic target). */
export function issueTarget(checkName: string): IssueTarget {
  return (
    ISSUE_TARGETS[checkName] ?? {
      area: 'unclassified',
      file: 'app/src/chat/AssistantSession.tsx',
      fix: 'No known fix for this check yet — inspect the turn in the report.',
    }
  );
}
