import { describe, expect, it } from '@jest/globals';
import { openTestDriver } from './__testutil__/betterSqlite3Driver';
import { MemoryDb } from './store';
import { extractFacts, learnFacts } from './facts';
import { recallMemories } from './recall';
import { HashEmbedder, cachedEmbedMany } from './embed';
import { FIXTURE_CHATS } from './fixtures';

describe('extractFacts', () => {
  it('learns the fixture facts', () => {
    expect(extractFacts('Please reply in Hindi from now on')).toEqual([
      { key: 'reply language', value: 'Hindi' },
    ]);
    expect(extractFacts("My dog's name is Bruno")).toEqual([{ key: "dog's name", value: 'Bruno' }]);
    expect(extractFacts("I'm vegetarian")).toEqual([{ key: 'diet', value: 'vegetarian' }]);
    expect(extractFacts('I am vegetarian')).toEqual([{ key: 'diet', value: 'vegetarian' }]);
    expect(extractFacts('I am a vegan')).toEqual([{ key: 'diet', value: 'vegan' }]);
    expect(extractFacts('My name is Sarfaraz')).toEqual([{ key: 'name', value: 'Sarfaraz' }]);
    expect(extractFacts("Remember this: my grandmother's village is called Pileru.")).toEqual([
      { key: "grandmother's village", value: 'Pileru' },
    ]);
  });

  it('never learns from questions', () => {
    for (const q of [
      "What is my dog's name?",
      "What's my name?",
      'What did I tell you about my diet?',
      "What was my grandmother's village called?",
    ]) {
      expect(extractFacts(q)).toEqual([]);
    }
  });

  it('ignores non-facts and caps lengths', () => {
    expect(extractFacts("I'm trying to cut down on sugar")).toEqual([]);
    expect(extractFacts('Explain photosynthesis')).toEqual([]);
    expect(extractFacts('hi')).toEqual([]);
    const long = extractFacts(`My nickname is ${'x'.repeat(500)}`)[0]!;
    expect(long.value.length).toBeLessThanOrEqual(200);
  });

  it('upserts into the store without piling up', () => {
    const db = new MemoryDb(openTestDriver());
    db.init();
    learnFacts(db, 'Please reply in English', 1, 100);
    learnFacts(db, 'Actually reply in Hindi', 2, 200);
    expect(db.getFact('reply language')).toMatchObject({ value: 'Hindi', source_msg: 2 });
    expect(db.factCount()).toBe(1);
    db.close();
  });
});

describe('hybrid memory over the long chat (Phase-3 pass test)', () => {
  async function seedLongChat(dim: number): Promise<{ db: MemoryDb; embedder: HashEmbedder }> {
    const db = new MemoryDb(openTestDriver(), { vectorDim: dim });
    db.init();
    const embedder = new HashEmbedder(dim);
    const long = FIXTURE_CHATS.find((c) => c.id === 'chat-30')!;
    // All user turns except the final question: recall runs before the
    // current turn is logged, so the query is never in the store.
    const userTurns = long.turns.filter((t) => t.role === 'user').slice(0, -1);
    const vecs = await cachedEmbedMany(
      db,
      embedder,
      userTurns.map((t) => t.content)
    );
    userTurns.forEach((t, i) => {
      const id = db.addChunk('turn', t.content, null, 1_700_000_000_000 + i);
      db.setChunkEmbedding(id, vecs[i]!);
    });
    return { db, embedder };
  }

  it.each([64, 256])('recalls the early Pileru fact from 50+ turns ago (dim %i)', async (dim) => {
    const { db, embedder } = await seedLongChat(dim);
    const long = FIXTURE_CHATS.find((c) => c.id === 'chat-30')!;
    const question = long.turns[long.turns.length - 1]!.content;
    const hits = await recallMemories(db, embedder, { query: question, limit: 3 });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => h.text.includes('Pileru'))).toBe(true);
    expect(hits[0]!.text).toContain('Pileru');
    db.close();
  });

  it('rejects an embedder whose width does not match the store', async () => {
    const db = new MemoryDb(openTestDriver(), { vectorDim: 64 });
    db.init();
    await expect(recallMemories(db, new HashEmbedder(32), { query: 'x' })).rejects.toThrow(
      /does not match/
    );
    db.close();
  });
});
