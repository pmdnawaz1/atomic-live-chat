import { describe, expect, it } from '@jest/globals';
import {
  classifyIntent,
  classifyWithFallback,
  extractEntity,
  extractTopic,
  rewriteFollowUp,
} from './rewrite';
import { FIXTURE_CHATS, followUpCases } from './fixtures';

describe('rewriteFollowUp', () => {
  it('resolves the right topic in every marked follow-up (bar: 9 of 10)', () => {
    const cases = followUpCases();
    expect(cases).toHaveLength(10);
    const failures: string[] = [];
    for (const { chat, turn, history } of cases) {
      const { query, rewritten } = rewriteFollowUp(turn.content, history);
      expect(rewritten).toBe(true);
      const lowered = query.toLowerCase();
      const missing = (turn.expectedTopicWords ?? []).filter((w) => !lowered.includes(w));
      if (missing.length > 0) failures.push(`${chat.id}: missing [${missing}] in "${query}"`);
    }
    expect(failures).toEqual([]);
  });

  it('rewrites the crisp cases exactly', () => {
    const byId = new Map(FIXTURE_CHATS.map((c) => [c.id, c]));
    const rewriteLast = (id: string) => {
      const c = byId.get(id)!;
      return rewriteFollowUp(c.turns[c.turns.length - 1]!.content, c.turns.slice(0, -1)).query;
    };
    expect(rewriteLast('chat-01')).toBe('iphone 17 price');
    expect(rewriteLast('chat-28')).toBe('Can you explain black holes more simply?');
    expect(rewriteLast('chat-18')).toBe('What else did Sang-il Lee direct?');
    expect(rewriteLast('chat-02')).toBe('silver gold rate');
  });

  it('leaves standalone turns untouched', () => {
    expect(rewriteFollowUp('Will it rain in Delhi tomorrow?', []).query).toBe(
      'Will it rain in Delhi tomorrow?'
    );
    expect(rewriteFollowUp('hi', [{ role: 'user', content: 'hello' }]).rewritten).toBe(false);
    expect(
      rewriteFollowUp('What is my dog doing?', [{ role: 'user', content: 'I have a dog' }])
        .rewritten
    ).toBe(false);
  });

  it('extracts topics and entities for substitution', () => {
    expect(extractTopic([{ role: 'user', content: 'Tell me about the iPhone 17' }])).toBe(
      'iphone 17'
    );
    expect(extractTopic([])).toBe('');
    expect(
      extractEntity([
        { role: 'user', content: 'Who directed Kokuho?' },
        { role: 'assistant', content: 'Kokuho (2025) was directed by Sang-il Lee.' },
      ])
    ).toBe('Sang-il Lee');
  });
});

describe('classifyIntent', () => {
  it('labels every fixture chat as expected', () => {
    const failures: string[] = [];
    for (const c of FIXTURE_CHATS) {
      const lastUser = [...c.turns].reverse().find((t) => t.role === 'user')!;
      const idx = c.turns.indexOf(lastUser);
      const history = c.turns.slice(0, idx);
      const { query, rewritten } = rewriteFollowUp(lastUser.content, history);
      // Only a genuine follow-up inherits its topic's freshness.
      const topicContext = rewritten
        ? ([...history].reverse().find((t) => t.role === 'user')?.content ?? '')
        : '';
      const intent = classifyIntent({ original: lastUser.content, rewritten: query, topicContext });
      if (intent !== c.intent) failures.push(`${c.id}: got ${intent}, want ${c.intent}`);
    }
    expect(failures).toEqual([]);
  });

  it('never routes on a prior turn alone: explicit commands stay in the current turn', () => {
    // A prior "search the web" must not send the current follow-up to the
    // provider: the rewritten query carries no search words of its own.
    expect(
      classifyIntent({
        original: 'What else did he direct?',
        rewritten: 'What else did Sang-il Lee direct?',
        topicContext: 'Search the web for Kokuho director',
      })
    ).toBe('chat');
    // ...while a follow-up still inherits its topic's freshness.
    expect(
      classifyIntent({
        original: 'and silver?',
        rewritten: 'silver gold rate',
        topicContext: 'What is the gold rate today?',
      })
    ).toBe('web_search');
  });

  it('recognizes tool actions, memory questions and explicit search', () => {
    const c = (original: string) => classifyIntent({ original, rewritten: original });
    expect(c('Open the results page in the browser')).toBe('tool_action');
    expect(c('Download the Phi model')).toBe('tool_action');
    expect(c('What is my name?')).toBe('memory_recall');
    expect(c('Search the web for scooters')).toBe('web_search');
    expect(c('What did Camus mean by the absurd?')).toBe('chat');
  });

  it('calls the LLM only when the rules are unsure', async () => {
    let calls = 0;
    const stub = async () => {
      calls += 1;
      return 'web_search' as const;
    };
    // Confident rule hit: no LLM call.
    await expect(
      classifyWithFallback({ original: 'What is my name?', rewritten: 'What is my name?' }, stub)
    ).resolves.toEqual({ intent: 'memory_recall', viaLlm: false });
    expect(calls).toBe(0);
    // Unsure (plain question, defaulted to chat): LLM wins.
    await expect(
      classifyWithFallback(
        { original: 'What is the capital of France?', rewritten: 'What is the capital of France?' },
        stub
      )
    ).resolves.toEqual({ intent: 'web_search', viaLlm: true });
    expect(calls).toBe(1);
    // LLM failure falls back to the rules.
    await expect(
      classifyWithFallback({ original: 'hi there, friend', rewritten: 'hi there, friend' }, () =>
        Promise.reject(new Error('no model'))
      )
    ).resolves.toEqual({ intent: 'chat', viaLlm: false });
  });
});
