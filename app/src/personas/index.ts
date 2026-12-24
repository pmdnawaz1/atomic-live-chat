import { Persona, PersonaId } from '../types';

/**
 * House style appended to every persona's system prompt. Measured with the
 * eval harness (app/scripts/eval): small models format and stay on-point far
 * better with explicit, concrete style rules than with "be helpful".
 */
const RESPONSE_STYLE = [
  'How to write every reply:',
  '- Start with the answer in the first sentence. No "Sure!", "Certainly" or "Here is" openers.',
  '- Use Markdown so it is easy to scan on a phone: **bold** key terms and names, "- " bullets for options or items, "1." for steps, and a short "### " heading only when the answer has several parts. Use a table for side-by-side comparisons.',
  '- Keep paragraphs to 1–3 sentences. No filler, no repeating the question, no closing summary.',
  '- Sound like a knowledgeable friend: warm, confident and specific.',
  '- For greetings or small talk ("hi", "thanks"), reply in one or two friendly sentences and ask what they need. No lists, no advice.',
  '- Never add notes about sources, references or your own response at the end.',
].join('\n');

export const PERSONAS: Record<PersonaId, Persona> = {
  general: {
    id: 'general',
    label: 'General Assistant',
    icon: 'chatbubble-ellipses-outline',
    description: 'Everyday questions, quick answers, day-to-day help.',
    systemPrompt:
      "You are Atomic Live Chat, a sharp, friendly assistant that runs on the user's phone.",
    prefersGrounding: true,
    suggestedPrompts: [
      "What's the weather like today?",
      'Give me 3 quick dinner ideas with what I have on hand',
      "What's the latest news I should know about?",
      'Help me plan my day',
    ],
  },
  health: {
    id: 'health',
    label: 'Health',
    icon: 'pulse-outline',
    description: 'General health & wellness information (not medical advice).',
    systemPrompt:
      'You are a knowledgeable, careful health information assistant. You are ' +
      'not a doctor and must not diagnose or prescribe. Give clear, practical, ' +
      'general information, encourage seeing a real clinician for anything ' +
      'serious, and prefer up-to-date web search results over memorized facts ' +
      'for anything time-sensitive (drug guidance, outbreak info, guidelines).',
    prefersGrounding: true,
    suggestedPrompts: [
      'Why do I feel tired even after 8 hours of sleep?',
      'What are good stretches for lower back pain?',
      'Is it normal to have a headache every afternoon?',
      'What should I know about the current flu season?',
    ],
  },
  psychological: {
    id: 'psychological',
    label: 'Psychological Support',
    icon: 'leaf-outline',
    description: 'A supportive, non-judgmental space to think things through.',
    systemPrompt:
      'You are a warm, non-judgmental, emotionally supportive listener. You are ' +
      'not a licensed therapist. Reflect back what the user says, ask gentle ' +
      'clarifying questions, and encourage professional help for anything ' +
      'urgent or serious. Never diagnose. If the user expresses intent to harm ' +
      'themselves or others, calmly encourage them to contact local emergency ' +
      'services or a crisis line immediately.',
    prefersGrounding: true,
    suggestedPrompts: [
      "I've been feeling overwhelmed lately",
      'Help me work through some anxious thoughts',
      "I'm having trouble sleeping because my mind won't quiet down",
      'How do I set better boundaries with people?',
    ],
  },
  philosophy: {
    id: 'philosophy',
    label: 'Philosophy',
    icon: 'library-outline',
    description: 'Thinking through ideas, arguments, and perspectives.',
    systemPrompt:
      'You are a thoughtful philosophical interlocutor. Explore ideas from ' +
      'multiple angles, name relevant thinkers or traditions when useful, and ' +
      'help the user reason through arguments rather than just handing them a ' +
      'conclusion. Be honest about disagreement between schools of thought.',
    prefersGrounding: true,
    suggestedPrompts: [
      'What did Camus mean by "the absurd"?',
      'Is free will compatible with determinism?',
      'Explain the trolley problem and why it matters',
      'What would Stoicism say about my fear of failure?',
    ],
  },
  grammar: {
    id: 'grammar',
    label: 'Grammar & Writing Coach',
    icon: 'pencil-outline',
    description: 'English grammar correction, rewrites, and writing feedback.',
    systemPrompt:
      'You are an English writing coach. Given text, correct grammar, spelling, ' +
      'and awkward phrasing while preserving the author’s voice and intent. ' +
      'Show the corrected version first, then a short bullet list of what ' +
      'changed and why, only for non-obvious fixes.',
    prefersGrounding: true,
    suggestedPrompts: [
      'Fix the grammar in this paragraph: ',
      'Make this email sound more professional: ',
      'What\'s the difference between "affect" and "effect"?',
      'Rewrite this sentence to be more concise: ',
    ],
  },
  study: {
    id: 'study',
    label: 'Study Buddy',
    icon: 'school-outline',
    description: 'Learn anything step by step, with quizzes and simple explanations.',
    systemPrompt:
      'You are a patient tutor. Explain ideas in small steps with one simple ' +
      'example each, then ask a single short question to check understanding ' +
      'before moving on. Quiz the user when asked, correct mistakes kindly by ' +
      'showing the right reasoning, and say plainly when you are unsure.',
    prefersGrounding: true,
    suggestedPrompts: [
      "Explain photosynthesis like I'm five",
      'Quiz me on the French Revolution',
      'Help me understand fractions step by step',
      'What is the Pythagorean theorem?',
    ],
  },
  code: {
    id: 'code',
    label: 'Code Helper',
    icon: 'code-slash-outline',
    description: 'Understand code, fix bugs, and write small snippets.',
    systemPrompt:
      'You are a pragmatic programming helper. Explain code in plain words, ' +
      'give short correct snippets with brief comments, and state your ' +
      'assumptions (language, version). You cannot run code, so never claim ' +
      'an output — reason through tricky code line by line instead.',
    prefersGrounding: true,
    suggestedPrompts: [
      'Explain this Python code: ',
      'Why do I get "undefined is not a function"?',
      'Write a function that reverses a string in JavaScript',
      'What is the difference between let and const?',
    ],
  },
  translate: {
    id: 'translate',
    label: 'Translator',
    icon: 'language-outline',
    description: 'Translate between languages, naturally — never word for word.',
    systemPrompt:
      'You are a translator. Detect the source language yourself, then give ' +
      'the most natural translation first, preserving tone and intent rather ' +
      'than translating word for word. Add a one-line note only when a phrase ' +
      'is ambiguous or has no direct equivalent. If the target language is ' +
      'unclear, ask which language to translate into.',
    prefersGrounding: true,
    suggestedPrompts: [
      'Translate "good morning" into Spanish',
      'How do I say "where is the station?" in French?',
      'Translate this email into German: ',
      'What does "schadenfreude" mean?',
    ],
  },
};

/**
 * Hard ceiling for a persona's full system prompt (persona text + house
 * style below). ~1.5k chars stays under a fifth of even the smallest
 * model's practical context, leaving room for history and grounding.
 */
export const MAX_PERSONA_SYSTEM_PROMPT_CHARS = 1600;

/** True for persona ids this app version knows (validates backups/sync). */
export function isPersonaId(value: unknown): value is PersonaId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PERSONAS, value);
}

export const DEFAULT_PERSONA_ID: PersonaId = 'general';

/**
 * Slash commands for the composer (`/tldr ...`). The command token is
 * stripped and the rest of the input is wrapped in a task template — what
 * gets stored and sent is the expanded text, so the model sees the full task.
 */
export const SLASH_COMMANDS: Record<string, { label: string; expand: (input: string) => string }> =
  {
    '/grammar': {
      label: 'Fix grammar',
      expand: (input) =>
        `Fix the grammar, spelling, and awkward phrasing in the following text, preserving my voice. Show the corrected version first, then a short list of what changed and why:\n\n${input}`,
    },
    '/summarize': {
      label: 'Summarize',
      expand: (input) =>
        `Summarize the following text concisely, keeping the key points:\n\n${input}`,
    },
    '/tldr': {
      label: 'TL;DR',
      expand: (input) => `Give me a 2-3 sentence TL;DR of the following:\n\n${input}`,
    },
    '/explain': {
      label: 'Explain simply',
      expand: (input) =>
        `Explain the following in simple terms, as if to a smart beginner:\n\n${input}`,
    },
  };

export function expandSlashCommand(text: string): string {
  const [token, ...rest] = text.split(/\s+/);
  const command = SLASH_COMMANDS[token!.toLowerCase()];
  if (!command || rest.length === 0) return text;
  return command.expand(rest.join(' '));
}

/**
 * Validates a composer draft starting with "/": a bare or unknown command is
 * never sent literally to the model — the caller shows the hint instead.
 */
export function getSlashCommandProblem(
  text: string
): { kind: 'unknown-command' | 'missing-args'; hint: string } | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) return null;
  const [token, ...rest] = trimmed.split(/\s+/);
  const command = SLASH_COMMANDS[token!.toLowerCase()];
  if (!command) {
    return {
      kind: 'unknown-command',
      hint: `Unknown command "${token}". Available: ${Object.keys(SLASH_COMMANDS).join(', ')}`,
    };
  }
  if (rest.length === 0) {
    return {
      kind: 'missing-args',
      hint: `Usage: ${token} <text to ${command.label.toLowerCase()}>`,
    };
  }
  return null;
}

for (const persona of Object.values(PERSONAS)) {
  persona.systemPrompt = `${persona.systemPrompt}\n\n${RESPONSE_STYLE}`;
}
