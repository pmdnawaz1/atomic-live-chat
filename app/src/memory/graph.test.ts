import { describe, expect, it } from '@jest/globals';
import { openTestDriver } from './__testutil__/betterSqlite3Driver';
import { MemoryDb } from './store';
import { extractAndStoreGraph, extractEntities, extractTriplets, planMultiHopQuery } from './graph';
import { recallGraphAugmentedMemories } from './recall';
import { HashEmbedder } from './embed';
import { planTurn, writeBackTurn } from './pipeline';

function openDb(dim = 8): MemoryDb {
  const db = new MemoryDb(openTestDriver(), { vectorDim: dim });
  db.init();
  return db;
}

describe('MRGraph SQLite Schema & Store Operations', () => {
  it('initializes graph tables and reports empty stats', () => {
    const db = openDb();
    const stats = db.graphStats();
    expect(stats).toEqual({
      entities: 0,
      triplets: 0,
      entityParagraphs: 0,
      entityClusters: 0,
    });
    db.close();
  });

  it('upserts entities with normalized name hashing and deduplication', () => {
    const db = openDb();
    const id1 = db.upsertEntity('Albert Einstein', 'person');
    const id2 = db.upsertEntity('albert einstein', 'person');
    expect(id1).toBe(id2);

    const ent = db.getEntity('Albert Einstein');
    expect(ent).toBeDefined();
    expect(ent?.id).toBe(id1);
    expect(ent?.entity_type).toBe('person');
    db.close();
  });

  it('inserts subject-predicate-object triplets', () => {
    const db = openDb();
    const tripId = db.insertTriplet('Albert Einstein', 'developed', 'Theory of Relativity');
    expect(tripId).toBeGreaterThan(0);

    const sub = db.getEntity('Albert Einstein');
    expect(sub).toBeDefined();

    const triplets = db.getTripletsForEntity(sub!.id);
    expect(triplets).toHaveLength(1);
    expect(triplets[0]!.subject).toBe('albert einstein');
    expect(triplets[0]!.predicate).toBe('developed');
    expect(triplets[0]!.object).toBe('theory of relativity');
    db.close();
  });

  it('links entities to chunks with provenance scores and returns neighborhood', () => {
    const db = openDb();
    const chunkId = db.addChunk('turn', 'Einstein published the relativity paper in 1905.');
    db.insertTriplet('Einstein', 'published', 'Relativity Paper');
    const ent = db.getEntity('Einstein');
    expect(ent).toBeDefined();

    db.linkEntityToChunk(ent!.id, chunkId, 0.95);

    const neighborhood = db.getGraphNeighborhood(['Einstein']);
    expect(neighborhood.entities.length).toBeGreaterThan(0);
    expect(neighborhood.triplets.length).toBe(1);
    expect(neighborhood.chunks.length).toBe(1);
    expect(neighborhood.chunks[0]!.text).toContain('Einstein published');
    db.close();
  });

  it('upserts entity clusters', () => {
    const db = openDb();
    const clusterId = db.upsertEntityCluster('Physics Pioneers', 'Cluster of quantum scientists');
    expect(clusterId).toBeGreaterThan(0);
    expect(db.graphStats().entityClusters).toBe(1);
    db.close();
  });
});

describe('On-Device Entity and Triplet Extraction (Perception)', () => {
  it('extracts proper noun entity spans', () => {
    const text = 'Albert Einstein worked at Princeton University in New Jersey.';
    const entities = extractEntities(text);
    const names = entities.map((e) => e.name);
    expect(names).toContain('Albert Einstein');
    expect(names).toContain('Princeton University');
    expect(names).toContain('New Jersey');
  });

  it('extracts verb relation triplets and tagged triplets', () => {
    const text =
      'Marie Curie discovered Radium. [TRIPLET: Marie Curie | won | Nobel Prize] My dog is Max.';
    const triplets = extractTriplets(text);

    expect(triplets.some((t) => t.subject === 'Marie Curie' && t.predicate === 'won')).toBe(true);
    expect(triplets.some((t) => t.subject === 'Marie Curie' && t.predicate === 'discovered')).toBe(
      true
    );
    expect(triplets.some((t) => t.subject === 'User' && t.predicate === 'has dog')).toBe(true);
  });

  it('extracts and stores graph in MemoryDb', () => {
    const db = openDb();
    const chunkId = db.addChunk('turn', 'Isaac Newton discovered Gravity in Cambridge.');
    const result = extractAndStoreGraph(
      db,
      'Isaac Newton discovered Gravity in Cambridge.',
      1,
      chunkId
    );

    expect(result.entities.length).toBeGreaterThan(0);
    expect(result.triplets.length).toBeGreaterThan(0);

    const stats = db.graphStats();
    expect(stats.entities).toBeGreaterThan(0);
    expect(stats.triplets).toBeGreaterThan(0);
    expect(stats.entityParagraphs).toBeGreaterThan(0);
    db.close();
  });
});

describe('Multi-Hop Query Planning and Graph-Augmented Recall (Thinking & Focus)', () => {
  it('decomposes queries into multi-hop retrieval plans', () => {
    const query = 'Who is the author of Relativity Theory?';
    const plan = planMultiHopQuery(query);

    expect(plan.originalQuery).toBe(query);
    expect(plan.seedEntities).toContain('Relativity Theory');
    expect(plan.hops.length).toBeGreaterThan(0);
  });

  it('retrieves graph evidence and graph-augmented memories', async () => {
    const db = openDb(8);
    const embedder = new HashEmbedder(8);

    const chunkId = db.addChunk('turn', 'Albert Einstein wrote Relativity Paper.');
    extractAndStoreGraph(db, 'Albert Einstein wrote Relativity Paper.', 1, chunkId);

    const recallResult = await recallGraphAugmentedMemories(db, embedder, {
      query: 'Who wrote Relativity Paper?',
    });

    expect(recallResult.plan).toBeDefined();
    expect(recallResult.tripletContext.length).toBeGreaterThan(0);
    expect(recallResult.chunks.length).toBeGreaterThan(0);
    db.close();
  });
});

describe('Pipeline Integration with Background Write-Back and Plan Turn', () => {
  it('automatically populates MRGraph during writeBackTurn and retrieves in planTurn', async () => {
    const db = openDb(8);
    const embedder = new HashEmbedder(8);

    await writeBackTurn({
      db,
      embedder,
      sessionId: 'sess-graph-1',
      userText: 'My brother is John and he lives in Tokyo.',
      assistantText: 'That is great! Tokyo is a vibrant city.',
    });

    const stats = db.graphStats();
    expect(stats.entities).toBeGreaterThan(0);

    const plan = await planTurn({
      text: 'Where does John live?',
      history: [],
      db,
      embedder,
      sessionId: 'sess-graph-1',
    });

    expect(
      plan.facts.some((f) => f.includes('john') || f.includes('tokyo') || f.includes('[graph]'))
    ).toBe(true);
    db.close();
  });
});
