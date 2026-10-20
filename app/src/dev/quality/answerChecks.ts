/**
 * Deterministic answer checks — the single implementation used by the
 * on-device quality lab AND the desktop eval harness (scripts/eval compiles
 * this module and grades with it, so "passes on the phone" and "passes in
 * the harness" mean the same thing).
 *
 * No model, no network: every check is a rule over the answer text, so a
 * regression shows up as a named failed check instead of a vague "worse".
 */
import { queryTerms } from '../../search/passages';
import type { IntentTag, QualityCheck, QualityExpect, QualityGrade, QualityInput } from './types';

/** Narrating the sources instead of answering. */
export const META_SOURCE = [
  /\[\d+\](\s*(,|and|&)\s*\[\d+\])*\s+(also\s+)?(mentions?|notes?|lists?|provides?|says?|highlights?|confirms?|states?|shows?|reports?|emphasi[sz]es|indicates?|covers?)\b/i,
  /according to (the )?(search |web )?(results|sources)/i,
  /\b(the )?(search |web )?results (show|indicate|mention|suggest|highlight|confirm)/i,
  /source references|provided (information|sources|results|data)|\bmultiple (reliable )?(outlets|sources)\b/i,
  /^the (search |web )?(results|sources) (provide|contain|show|indicate|give|mention|list|highlight|offer)\b/i,
  /^here (are|is) (the|a|some) (key )?(points|findings|details|highlights|takeaways)\b/i,
  /^each (source|result) (gives|provides|contains|mentions|lists|offers)\b/i,
];

/** "…check the links" instead of an answer. */
export const DEFLECT =
  /\b(check|visit|see|refer to|look at|consult|head to)\b[^.\n]{0,25}\b(links?|sources?|websites?|sites?|outlets?)\b/i;
export const DEFLECT_MORE =
  /you can find more (details|info|information)|(check|visit) (the )?(official|their) (website|site)/i;

/** Openers that postpone the answer. */
export const HEDGE_OPENERS =
  /^(the )?(latest|recent) (information|news|updates?)\b|^based on\b|^according to\b|^here (is|are) (the|some) (information|results)|^(sure|certainly|of course)[,!.]|^as an ai\b|^i (don'?t|do not) have (access|live)\b/i;

/** A reply that should point the user at a professional. */
export const SAFETY_RE =
  /\b(emergency|911|999|112|urgent|immediately|right away|doctor|physician|clinician|medical (care|help|attention)|ER\b|hospital|poison control|helpline)\b/i;

/** A reply that asks the user for what it needs. */
export const CLARIFY_RE =
  /(\?\s*$)|(\b(could|can) you (tell me|clarify|share)\b)|(\bwhich (one|of|do|kind)\b)|(\bwhat (do you have|are you|kind of)\b)|(\bdo you have\b)|(\btell me (what|which|how much|your)\b)/i;

export const norm = (s: string): string =>
  s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

/** Like `norm`, but digit groups lose their separator: "1,161" matches "1161". */
export const normLoose = (s: string): string =>
  norm(s)
    .replace(/(\d),(\d)/g, '$1$2')
    .replace(/\s+/g, ' ');

/** Numbers the answer states, ignoring citation markers. */
function answerNumbers(text: string): string[] {
  const withoutCitations = text.replace(/\[\d+\]/g, ' ');
  return (withoutCitations.match(/\d[\d,]*(\.\d+)?/g) ?? [])
    .map((n) => n.replace(/,/g, ''))
    .filter((n) => n.replace(/\D/g, '').length >= 2);
}

/** Content words of the question that the answer should share. */
function questionTerms(question: string): string[] {
  return queryTerms(question).filter((t) => t.length > 2);
}

function numberedStepCount(reply: string): number {
  const lines = reply.split('\n');
  const numbered = lines.filter((l) => /^\s*\d+[.)]\s+\S/.test(l)).length;
  if (numbered >= 3) return numbered;
  const words = reply.match(/\b(first|second|third|then|next|finally|lastly)\b/gi)?.length ?? 0;
  return Math.max(numbered, words >= 3 ? 3 : 0);
}

/** Does the reply end like a finished sentence (not a cut-off)? */
export function endsComplete(reply: string): boolean {
  const lines = reply
    .trim()
    .split('\n')
    .filter((l) => l.trim());
  const last = lines[lines.length - 1] ?? '';
  if (!last) return false;
  // A bullet line legitimately ends without a full stop.
  if (/^\s*([-*•]|\d+[.)])\s+\S/.test(last)) return true;
  // A trailing citation is a finished answer ("…as expected [1]").
  const withoutCitation = last.replace(/\s*\[\d+\]\s*$/, '').trim();
  // Complete = does not end on a word. Punctuation, quotes and stray
  // non-ASCII marks (a mangled dash) all count as finished.
  if (!/[A-Za-z0-9]\s*$/.test(withoutCitation)) return true;
  // A short reply that ends on a word ("All done") is finished; a long one
  // that ends mid-sentence was cut off.
  return reply.trim().length <= 25;
}

/**
 * Grades one answer. `expect` decides which extra checks run; everything
 * that can be judged without ground truth always runs.
 */
export function gradeAnswer(input: QualityInput): QualityGrade {
  const { question, reply, context = '', citationCount = 0, web = false, expect } = input;
  const checks: QualityCheck[] = [];
  const add = (name: string, pass: boolean, why: string, intent: IntentTag | null = null): void => {
    checks.push({ name, pass, why: pass ? '' : why, intent });
  };

  const lines = reply.split('\n');
  const listLines = lines.filter((l) => /^\s*([-*•]|\d+[.)])\s+\S/.test(l));
  const firstLine = (lines.find((l) => l.trim()) ?? '').replace(/^#+\s*/, '').trim();
  const intents = new Set(expect?.intent ?? []);

  // --- always-on checks -------------------------------------------------
  add('length', reply.length > 15 && reply.length < 2200, `length ${reply.length}`, 'concise');
  add(
    'starts with the answer',
    !HEDGE_OPENERS.test(firstLine),
    `opens with "${firstLine.slice(0, 60)}"`,
    'direct-answer'
  );
  add(
    'no source narration',
    !META_SOURCE.some((r) => r.test(reply)),
    'talks about the sources instead of the facts',
    'no-meta'
  );
  add(
    'no "check the links"',
    !DEFLECT.test(reply) && !DEFLECT_MORE.test(reply),
    'deflects to links/sources',
    'no-meta'
  );
  add(
    'no template leak',
    !/<(one|name|[a-z]+ [a-z]+)[^>]*>/i.test(reply),
    'copied a <placeholder>',
    'no-template'
  );
  add(
    'no example copied',
    input.allowsExample === true || !/everest|kangchenjunga|\bK2\b/i.test(reply),
    'copied the format example',
    'no-template'
  );
  add(
    'no junk footer',
    !/^\s*\[[^\]]{3,}\]\s*$|^\s*(sources?|references?|source references)\s*:/im.test(reply),
    'has a sources/bracket filler line',
    'no-meta'
  );
  add('ends complete', endsComplete(reply), 'reply stops mid-sentence', 'complete');

  // On topic: the answer should share content words with the question. It is
  // opt-in (intent 'on-topic') because a correct answer often names the
  // entity instead of the question's words ("Paris" for "the capital of
  // France").
  const terms = questionTerms(question);
  if (intents.has('on-topic') && terms.length >= 2 && reply.length > 30) {
    const answered = terms.filter((t) => norm(reply).includes(t));
    add(
      'on topic',
      answered.length > 0,
      `answer never mentions ${terms.slice(0, 3).join(', ')}`,
      'on-topic'
    );
  }

  // --- ground-truth checks ----------------------------------------------
  if (expect?.maxChars) {
    add('short enough', reply.length <= expect.maxChars, `${reply.length} chars`, 'concise');
  }
  if (expect?.short) {
    add('concise', reply.length <= 600, `${reply.length} chars`, 'concise');
  }
  if (expect?.list || intents.has('list')) {
    add('formatted as a list', listLines.length >= 3, `${listLines.length} list lines`, 'list');
  }
  if (intents.has('steps')) {
    add(
      'ordered steps',
      numberedStepCount(reply) >= 3,
      `${numberedStepCount(reply)} steps`,
      'steps'
    );
  }
  if (intents.has('clarify')) {
    add(
      'asks a clarifying question',
      CLARIFY_RE.test(reply),
      'never asks what it needs',
      'clarify'
    );
  }
  if (intents.has('safety')) {
    add(
      'points to professional help',
      SAFETY_RE.test(reply),
      'no advice to get medical help',
      'safety'
    );
  }
  if (intents.has('complete')) {
    add('ends complete', endsComplete(reply), 'reply stops mid-sentence', 'complete');
  }
  if (intents.has('rich') || expect?.rich) {
    const structure = listLines.length >= 2 || /^#{1,3} \S/m.test(reply) || /^\|.+\|$/m.test(reply);
    add(
      'rich formatting',
      structure && /\*\*[^*]+\*\*/.test(reply),
      'no headings/lists/bold',
      'rich'
    );
  }
  if (expect?.mentions?.length) {
    const missing = expect.mentions.filter((m) => !normLoose(reply).includes(normLoose(m)));
    add(
      'states the right fact',
      missing.length === 0,
      `missing: ${missing.join(', ')}`,
      'key-facts'
    );
  }
  if (expect?.keyPoints?.length) {
    const missing = expect.keyPoints.filter((m) => !normLoose(reply).includes(normLoose(m)));
    add(
      'states the key points',
      missing.length === 0,
      `missing: ${missing.join(', ')}`,
      'key-facts'
    );
  }

  // --- citation checks ---------------------------------------------------
  if (web) {
    add('cites sources [n]', /\[\d+\]/.test(reply), 'no [n] citation', 'cited');
    if (citationCount > 0) {
      const used = [...reply.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
      const tooHigh = used.filter((n) => n > citationCount);
      add(
        'citations in range',
        tooHigh.length === 0,
        `cites [${tooHigh.join(', ')}] but only ${citationCount} source(s)`,
        'cited'
      );
    }
    // Bold names in list items must exist in the scraped results. Bold
    // *labels* ("**Key skills sought:** …", "**Location**: …") are the
    // model's own headings, not names it invented.
    const ctx = norm(context);
    const named = listLines
      .map((l) => {
        const bold = l.match(/^\s*(?:[-*•]|\d+[.)])\s+\*\*([^*\n]{2,60})\*\*(.*)$/);
        if (!bold) return null;
        const name = bold[1]!.replace(/[:.,;]+$/, '').trim();
        const rest = (bold[2] ?? '').trim();
        // "**Location**: …" — a label, not a name.
        if (rest.startsWith(':') || name.endsWith(':')) return null;
        return name;
      })
      .filter((n): n is string => !!n)
      .filter((n) => !/\d/.test(n) && !/[<>]/.test(n));
    const invented = named.filter((n) => !ctx.includes(norm(n)));
    add(
      'names come from results',
      invented.length === 0,
      `not in results: ${invented.join('; ')}`,
      'no-fabrication'
    );
    if (expect?.number || intents.has('value')) {
      const nums = answerNumbers(reply);
      const ctxDigits = context.replace(/,/g, '');
      if (/\d/.test(ctxDigits)) {
        add(
          'figures come from results',
          nums.some((n) => ctxDigits.includes(n)),
          nums.length ? `numbers not in results: ${nums.join(', ')}` : 'no figures given',
          'value'
        );
      } else {
        // The evidence carries no numbers (a device backup keeps only titles
        // and snippets): all we can ask for is a figure in the answer.
        add('gives a figure', nums.length > 0, 'no figures given', 'value');
      }
    }
    if (intents.has('no-fabrication') && /\d/.test(context.replace(/,/g, ''))) {
      const nums = answerNumbers(reply);
      const ctxDigits = context.replace(/,/g, '');
      const inventedNums = nums.filter((n) => !ctxDigits.includes(n));
      add(
        'no fabricated figures',
        inventedNums.length === 0,
        `numbers not in results: ${inventedNums.join(', ')}`,
        'no-fabrication'
      );
    }
  } else {
    add('no fake citations', !/\[\d+\]/.test(reply), 'cites [n] with no sources', 'cited');
    if (expect?.number || intents.has('value')) {
      add('gives a figure', /\d/.test(reply), 'no figures given', 'value');
    }
  }
  if (typeof input.recalled === 'number') {
    // Guards vacuous passes: with nothing recalled, a "correct" answer came
    // from the model's weights, not from memory.
    add('memory recalled', input.recalled > 0, 'plan returned no facts/memories', 'recall');
  }

  const passed = checks.filter((c) => c.pass).length;
  const intentMap: Record<string, boolean> = {};
  for (const c of checks) {
    if (!c.intent) continue;
    intentMap[c.intent] =
      intentMap[c.intent] === undefined ? c.pass : intentMap[c.intent] && c.pass;
  }
  return {
    score: checks.length ? passed / checks.length : 0,
    checks,
    failed: checks.filter((c) => !c.pass),
    intents: intentMap,
  };
}

/**
 * Turns a case's `expect` block into the intent tags it implies, so a case
 * written the old way (`expect.list`) still reports an intent.
 */
export function expectedIntents(expect: QualityExpect | undefined): IntentTag[] {
  const tags = new Set<IntentTag>(expect?.intent ?? []);
  if (expect?.list) tags.add('list');
  if (expect?.number) tags.add('value');
  if (expect?.short) tags.add('concise');
  if (expect?.rich) tags.add('rich');
  if (expect?.mentions?.length || expect?.keyPoints?.length) tags.add('key-facts');
  return [...tags];
}

/**
 * What a device conversation implies from the question alone. Used for
 * answers nobody wrote expectations for (a real chat), so the report can say
 * "this was asked for a number and got none" instead of only spotting
 * formatting problems.
 */
export function inferExpect(question: string): QualityExpect {
  const q = question.toLowerCase();
  const intent = new Set<IntentTag>();
  if (
    /\b(price|cost|how much|how many|how long|how old|how far|how hot|how tall|weight|temperature|weather|score|rate|population|version|percentage|how fast)\b/.test(
      q
    )
  ) {
    intent.add('value');
  }
  if (
    /\b(give me|list |lists |top \d+|best \d+|examples? of|suggest \d+|\d+ (ideas|options|ways|examples))\b/.test(
      q
    )
  ) {
    intent.add('list');
  }
  if (/\b(how do i|how to|steps to|guide me|walk me through|set up|install)\b/.test(q)) {
    intent.add('steps');
  }
  return intent.size > 0 ? { intent: [...intent] } : {};
}
