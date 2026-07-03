// @vitest-environment node
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { beforeAll, describe, expect, it } from 'vitest';
import { type MetricEvent } from '@application';
import { aContextObject } from '@test-support/context-object-builder';
import { contextRepositoryContract } from '@test-support/context-repository-contract';
import { toRecord, type ContextRecord } from '../context-object-record';
import { type SqliteClientPort } from './sqlite-client-port';
import { SqliteContextRepository } from './sqlite-context-repository';
import { SqliteMetricsSink } from './sqlite-metrics-sink';
import { createSqliteOperations, type SqliteDatabaseLike } from './sqlite-operations';
import { contextRecordToBind, UPSERT_CONTEXT_SQL } from './sqlite-statements';
import {
  type SqliteRequest,
  type SqliteResultByOp,
  type SqliteSearchHit,
  type SqliteTagCountRow,
} from './sqlite-protocol';

/**
 * Run the shared ContextRepository contract against the REAL sqlite-wasm engine (ADR-0011 §8):
 * sqlite-wasm executes under Node with an in-memory database, so the exact SQL, FTS5 index and
 * BM25 ranking that ship in the Worker are verified in Vitest — no browser, no OPFS, no fakes.
 * The postMessage transport is unit-tested separately (sqlite-worker-client.test.ts); the OPFS
 * path itself is exercised end-to-end by Playwright on Chromium and Firefox.
 */
type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModule>>;
let sqlite3: Sqlite3;

beforeAll(async () => {
  sqlite3 = await sqlite3InitModule();
});

/** SqliteClientPort implemented directly over the operations module — same code the Worker runs. */
class DirectClient implements SqliteClientPort {
  private readonly operations: ReturnType<typeof createSqliteOperations>;
  private nextId = 1;

  constructor(db?: SqliteDatabaseLike) {
    const database = db ?? (new sqlite3.oo1.DB(':memory:') as unknown as SqliteDatabaseLike);
    this.operations = createSqliteOperations(database);
  }

  private run<Op extends SqliteRequest['op']>(
    op: Op,
    payload: Omit<Extract<SqliteRequest, { op: Op }>, 'id' | 'op'>,
  ): Promise<SqliteResultByOp[Op]> {
    const id = this.nextId;
    this.nextId += 1;
    try {
      const request = { id, op, ...payload } as Extract<SqliteRequest, { op: Op }>;
      return Promise.resolve(this.operations.execute(request));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  async save(record: ContextRecord): Promise<null> {
    return this.run('save', { record });
  }
  async findById(contextId: string): Promise<ContextRecord | null> {
    return this.run('find-by-id', { contextId });
  }
  async delete(contextId: string): Promise<null> {
    return this.run('delete', { contextId });
  }
  async listAll(): Promise<ContextRecord[]> {
    return this.run('list-all', {});
  }
  async search(match: string, limit: number): Promise<SqliteSearchHit[]> {
    return this.run('search', { match, limit });
  }
  async listRelated(contextId: string, kind: string | null): Promise<ContextRecord[]> {
    return this.run('list-related', { contextId, kind });
  }
  async listBacklinks(contextId: string, kind: string | null): Promise<ContextRecord[]> {
    return this.run('list-backlinks', { contextId, kind });
  }
  async listTags(): Promise<SqliteTagCountRow[]> {
    return this.run('list-tags', {});
  }
  async listByTag(tag: string): Promise<ContextRecord[]> {
    return this.run('list-by-tag', { tag });
  }
  async recordEvent(event: MetricEvent): Promise<null> {
    return this.run('record-event', { event });
  }
  async listEvents(): Promise<MetricEvent[]> {
    return this.run('list-events', {});
  }
  async needsMigration(): Promise<boolean> {
    return this.run('needs-migration', {});
  }
  async migrate(
    records: ReadonlyArray<ContextRecord>,
    events: ReadonlyArray<MetricEvent>,
  ): Promise<null> {
    return this.run('migrate', { records, events });
  }
}

contextRepositoryContract(
  'SqliteContextRepository (real sqlite-wasm engine, in-memory database)',
  () => new SqliteContextRepository(new DirectClient()),
);

describe('SqliteContextRepository ranking specifics (FTS5/BM25)', () => {
  it('boosts title over tags over body for the same term, ascending-id tie-break', async () => {
    const repo = new SqliteContextRepository(new DirectClient());
    await repo.save(aContextObject({ id: 'body-hit', title: 'Meeting', body: 'notes database x' }));
    await repo.save(aContextObject({ id: 'tag-hit', title: 'Meeting', tags: ['database'] }));
    await repo.save(aContextObject({ id: 'title-hit', title: 'Database', body: 'unrelated' }));
    const result = await repo.search({ text: 'database' });
    expect(result.matches.map((m) => m.object.id)).toEqual(['title-hit', 'tag-hit', 'body-hit']);
    expect(result.matches.every((m) => m.score > 0)).toBe(true);
  });

  it('respects the query limit', async () => {
    const repo = new SqliteContextRepository(new DirectClient());
    for (let i = 0; i < 5; i += 1) {
      await repo.save(aContextObject({ id: `ctx-${i}`, title: `database note ${i}` }));
    }
    const result = await repo.search({ text: 'database', limit: 2 });
    expect(result.matches.length).toBe(2);
  });

  it('reports retrieval latency via tookMs', async () => {
    const repo = new SqliteContextRepository(new DirectClient());
    await repo.save(aContextObject({ id: 'a', title: 'database' }));
    const result = await repo.search({ text: 'database' });
    expect(result.tookMs).toBeGreaterThanOrEqual(0);
  });

  it('folds ligatures and full-width forms like the fallback ranker (recall parity)', async () => {
    const repo = new SqliteContextRepository(new DirectClient());
    await repo.save(aContextObject({ id: 'lig', title: 'ﬁnance report' })); // U+FB01 ligature
    await repo.save(aContextObject({ id: 'wide', title: 'ｄａｔａｂａｓｅ notes' })); // full-width
    await repo.save(aContextObject({ id: 'accent', title: 'café plans' }));
    expect((await repo.search({ text: 'finance' })).matches.map((m) => m.object.id)).toEqual([
      'lig',
    ]);
    expect((await repo.search({ text: 'database' })).matches.map((m) => m.object.id)).toEqual([
      'wide',
    ]);
    expect((await repo.search({ text: 'cafe' })).matches.map((m) => m.object.id)).toEqual([
      'accent',
    ]);
  });
});

describe('SqliteMetricsSink (PDR-0005) on the real engine', () => {
  it('records content-free events and computes the North Star locally', async () => {
    const client = new DirectClient();
    const sink = new SqliteMetricsSink(client);
    const captured = aContextObject({ id: 'ctx-1' });
    await sink.record({
      kind: 'context-captured',
      contextId: captured.id,
      at: captured.createdAt,
    });
    await sink.record({
      kind: 'retrieval-attempted',
      sessionId: 's-1',
      resultCount: 1,
      at: captured.createdAt,
    });
    await sink.record({
      kind: 'retrieval-succeeded',
      sessionId: 's-1',
      contextId: captured.id,
      resultRank: 0,
      matchedIntentionalCapture: true,
      at: captured.createdAt,
    });
    const snapshot = await sink.snapshot();
    expect(snapshot.meaningfulRetrievals).toBe(1);
    expect(snapshot.capturedCount).toBe(1);
    expect(snapshot.retrievalSuccessRate).toBe(1);
  });
});

describe('one-time Dexie → SQLite migration (ADR-0011 §6)', () => {
  const record = (id: string, title: string): ContextRecord =>
    toRecord(aContextObject({ id, title }));
  const event: MetricEvent = {
    kind: 'context-captured',
    contextId: aContextObject({ id: 'ctx-m' }).id,
    at: aContextObject({ id: 'ctx-m' }).createdAt,
  };

  it('is needed exactly once: the flag commits atomically with the data', async () => {
    const client = new DirectClient();
    expect(await client.needsMigration()).toBe(true);
    await client.migrate([record('ctx-m', 'Migrated note')], [event]);
    expect(await client.needsMigration()).toBe(false);
    expect((await client.listAll()).map((r) => r.id)).toEqual(['ctx-m']);
    expect((await client.listEvents()).length).toBe(1);
  });

  it('re-running the migration cannot duplicate data (idempotent)', async () => {
    const client = new DirectClient();
    await client.migrate([record('ctx-m', 'Migrated note')], [event]);
    await client.migrate([record('ctx-m', 'Migrated note')], [event]);
    expect((await client.listAll()).length).toBe(1);
    expect((await client.listEvents()).length).toBe(1);
  });

  it('migrated objects are immediately searchable (FTS projection is written too)', async () => {
    const client = new DirectClient();
    await client.migrate([record('ctx-m', 'Database indexing strategy')], []);
    const repo = new SqliteContextRepository(client);
    const result = await repo.search({ text: 'database' });
    expect(result.matches[0]?.object.id).toBe('ctx-m');
  });
});

describe('metric-event validation on read (untrusted rows must not poison the North Star)', () => {
  it('skips tampered event rows instead of crashing every future snapshot', async () => {
    const db = new sqlite3.oo1.DB(':memory:') as unknown as SqliteDatabaseLike;
    const operations = createSqliteOperations(db);
    const good: MetricEvent = {
      kind: 'context-captured',
      contextId: aContextObject({ id: 'ctx-1' }).id,
      at: aContextObject({ id: 'ctx-1' }).createdAt,
    };
    operations.execute({ id: 1, op: 'record-event', event: good });
    for (const tampered of ['null', '42', '"a string"', '{}', 'not json at all']) {
      db.exec({ sql: 'INSERT INTO events (event) VALUES ($event)', bind: { $event: tampered } });
    }
    const events = operations.execute({ id: 2, op: 'list-events' });
    expect(events).toEqual([good]);
  });
});

describe('JSON→edge-table projection backfill (ADR-0012 §3)', () => {
  /**
   * Simulate a pre-ADR-0012 database: rows exist in `contexts` (JSON columns only), the
   * `edge-projection` flag is unset, and no projection rows exist — the exact state an S02/S03
   * database is in when the new code first boots on it.
   */
  function legacyDatabaseWith(records: ReadonlyArray<ContextRecord>): SqliteDatabaseLike {
    const db = new sqlite3.oo1.DB(':memory:') as unknown as SqliteDatabaseLike;
    createSqliteOperations(db); // Creates the schema (and sets the flag on the empty table).
    for (const record of records) {
      db.exec({ sql: UPSERT_CONTEXT_SQL, bind: contextRecordToBind(record) });
    }
    db.exec({ sql: "DELETE FROM meta WHERE key = 'edge-projection'" });
    db.exec({ sql: 'DELETE FROM context_edges' });
    db.exec({ sql: 'DELETE FROM context_tags' });
    return db;
  }

  /** Boot the shipped code over the legacy database — construction runs the backfill. */
  function repositoryOver(db: SqliteDatabaseLike): SqliteContextRepository {
    return new SqliteContextRepository(new DirectClient(db));
  }

  it('rebuilds edge and tag projections from existing JSON rows exactly once', async () => {
    const target = toRecord(aContextObject({ id: 'x', title: 'Target' }));
    const source = toRecord(
      aContextObject({
        id: 'src',
        tags: ['alpha'],
        relationships: [{ kind: 'depends-on', targetId: 'x' }],
      }),
    );
    const db = legacyDatabaseWith([target, source]);
    const repo = repositoryOver(db);

    const alpha = aContextObject({ id: 'src', tags: ['alpha'] }).tags[0];
    if (alpha === undefined) {
      throw new Error('Test fixture must carry the alpha tag');
    }
    expect((await repo.listBacklinks(aContextObject({ id: 'x' }).id)).map((o) => o.id)).toEqual([
      'src',
    ]);
    expect(await repo.listTags()).toEqual([{ tag: 'alpha', count: 1 }]);
    expect((await repo.listByTag(alpha)).map((o) => o.id)).toEqual(['src']);

    // Idempotent: a second boot with the flag set must not double-project.
    const again = repositoryOver(db);
    expect(await again.listTags()).toEqual([{ tag: 'alpha', count: 1 }]);
  });

  it('dedupes a tampered duplicate-bearing row instead of aborting the backfill', async () => {
    const target = toRecord(aContextObject({ id: 'x' }));
    const tampered: ContextRecord = {
      ...toRecord(aContextObject({ id: 'dup' })),
      tags: ['alpha', 'alpha'],
      relationships: [
        { kind: 'relates-to', targetId: 'x' },
        { kind: 'relates-to', targetId: 'x' },
      ],
    };
    const repo = repositoryOver(legacyDatabaseWith([target, tampered]));

    // The whole point (ADR-0012 §1): no PRIMARY KEY violation, projections deduped.
    expect(await repo.listTags()).toEqual([{ tag: 'alpha', count: 1 }]);
    expect((await repo.listBacklinks(aContextObject({ id: 'x' }).id)).map((o) => o.id)).toEqual([
      'dup',
    ]);
  });

  it('skips a structurally corrupt row while projecting the rest', async () => {
    const good = toRecord(aContextObject({ id: 'good', tags: ['alpha'] }));
    const db = legacyDatabaseWith([good]);
    db.exec({
      sql: `INSERT INTO contexts (id, title, body, tags, relationships, provenance_source,
              provenance_captured_at, status, created_at, updated_at, search_text)
            VALUES ('bad', 't', 'b', 'not-json', '[]', 'manual',
              '2026-07-02T12:00:00.000Z', 'active',
              '2026-07-02T12:00:00.000Z', '2026-07-02T12:00:00.000Z', 't b')`,
    });
    const repo = repositoryOver(db);
    expect(await repo.listTags()).toEqual([{ tag: 'alpha', count: 1 }]);
  });

  it('objects arriving via the one-time Dexie migration are immediately visible to the edge/tag queries', async () => {
    const client = new DirectClient();
    const target = toRecord(aContextObject({ id: 'x', title: 'Migrated target' }));
    const source = toRecord(
      aContextObject({
        id: 'src',
        tags: ['alpha'],
        relationships: [{ kind: 'depends-on', targetId: 'x' }],
      }),
    );
    await client.migrate([target, source], []);
    const repo = new SqliteContextRepository(client);

    // Pins the ADR-0012 §2 choke-point: migrate flows through saveRecord, so projections exist
    // even though the backfill flag committed before the migration ran.
    expect((await repo.listBacklinks(aContextObject({ id: 'x' }).id)).map((o) => o.id)).toEqual([
      'src',
    ]);
    expect(await repo.listTags()).toEqual([{ tag: 'alpha', count: 1 }]);
  });

  it('a duplicate-bearing Dexie row migrates with deduped projections rather than aborting', async () => {
    const client = new DirectClient();
    const target = toRecord(aContextObject({ id: 'x' }));
    const tampered: ContextRecord = {
      ...toRecord(aContextObject({ id: 'dup' })),
      tags: ['alpha', 'alpha'],
      relationships: [
        { kind: 'relates-to', targetId: 'x' },
        { kind: 'relates-to', targetId: 'x' },
      ],
    };
    await client.migrate([target, tampered], []);
    const repo = new SqliteContextRepository(client);
    expect(await repo.listTags()).toEqual([{ tag: 'alpha', count: 1 }]);
    expect((await repo.listBacklinks(aContextObject({ id: 'x' }).id)).map((o) => o.id)).toEqual([
      'dup',
    ]);
  });
});

describe('boundary validation on read (SECURITY.md: rows are untrusted)', () => {
  it('skips structurally corrupt rows in listAll and fails loudly on direct fetch', async () => {
    const db = new sqlite3.oo1.DB(':memory:') as unknown as SqliteDatabaseLike;
    const operations = createSqliteOperations(db);
    operations.execute({ id: 1, op: 'save', record: toRecord(aContextObject({ id: 'good' })) });
    // Corrupt a row the way only out-of-band writes could: invalid JSON in the tags column.
    db.exec({
      sql: `INSERT INTO contexts (id, title, body, tags, relationships, provenance_source,
              provenance_captured_at, status, created_at, updated_at, search_text)
            VALUES ('bad', 't', 'b', 'not-json', '[]', 'manual',
              '2026-07-02T12:00:00.000Z', 'active',
              '2026-07-02T12:00:00.000Z', '2026-07-02T12:00:00.000Z', 't b')`,
    });
    expect(operations.execute({ id: 2, op: 'list-all' }).map((r) => r.id)).toEqual(['good']);
    expect(() => operations.execute({ id: 3, op: 'find-by-id', contextId: 'bad' })).toThrow(
      /Corrupt Context Object record/,
    );
  });
});
