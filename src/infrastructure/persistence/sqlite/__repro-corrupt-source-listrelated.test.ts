// @vitest-environment node
// TEMPORARY reproducer for the corrupt-SOURCE listRelated divergence claim — delete after run.
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { beforeAll, describe, expect, it } from 'vitest';
import { type MetricEvent } from '@application';
import { aContextObject } from '@test-support/context-object-builder';
import { toRecord, type ContextRecord } from '../context-object-record';
import { IndexedDbContextRepository } from '../indexeddb-context-repository';
import { type ContextDatabase } from '../context-database';
import { SqliteContextRepository } from './sqlite-context-repository';
import { SqliteContextRepository as MainSqliteContextRepository } from './__main-version-sqlite-context-repository';
import { createSqliteOperations, type SqliteDatabaseLike } from './sqlite-operations';
import { type SqliteClientPort } from './sqlite-client-port';
import {
  type SqliteRequest,
  type SqliteResultByOp,
  type SqliteSearchHit,
  type SqliteTagCountRow,
} from './sqlite-protocol';

type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModule>>;
let sqlite3: Sqlite3;

beforeAll(async () => {
  sqlite3 = await sqlite3InitModule();
});

class DirectClient implements SqliteClientPort {
  private readonly operations: ReturnType<typeof createSqliteOperations>;
  private nextId = 1;

  constructor(db: SqliteDatabaseLike) {
    this.operations = createSqliteOperations(db);
  }

  private run<Op extends SqliteRequest['op']>(
    op: Op,
    payload: Omit<Extract<SqliteRequest, { op: Op }>, 'id' | 'op'>,
  ): Promise<SqliteResultByOp[Op]> {
    const id = this.nextId;
    this.nextId += 1;
    const request = { id, op, ...payload } as Extract<SqliteRequest, { op: Op }>;
    return Promise.resolve(this.operations.execute(request));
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

/** Minimal stand-in for the Dexie table surface the adapter actually touches. */
class FakeTable {
  readonly rows = new Map<string, ContextRecord>();
  async get(id: string): Promise<ContextRecord | undefined> {
    return this.rows.get(id);
  }
  async put(record: ContextRecord): Promise<void> {
    this.rows.set(record.id, record);
  }
  async delete(id: string): Promise<void> {
    this.rows.delete(id);
  }
  async toArray(): Promise<ContextRecord[]> {
    return [...this.rows.values()];
  }
}

const source = aContextObject({
  id: 'source',
  relationships: [{ kind: 'relates-to', targetId: 'target-1' }],
});
const target = aContextObject({ id: 'target-1', title: 'Target one' });

describe('REPRO: listRelated on a source row corrupted out-of-band after projection', () => {
  it('SESSION-4 sqlite returns the projected targets', async () => {
    const db = new sqlite3.oo1.DB(':memory:') as unknown as SqliteDatabaseLike;
    const repo = new SqliteContextRepository(new DirectClient(db));
    await repo.save(target);
    await repo.save(source);
    db.exec({ sql: "UPDATE contexts SET tags = 'not-json' WHERE id = 'source'" });

    const related = await repo.listRelated(source.id);
    // eslint-disable-next-line no-console
    console.log('SESSION-4 sqlite listRelated(source):', JSON.stringify(related.map((o) => o.id)));
    expect(related.map((o) => o.id)).toEqual(['target-1']);
  });

  it('MAIN sqlite returns [] for the identical store state', async () => {
    const db = new sqlite3.oo1.DB(':memory:') as unknown as SqliteDatabaseLike;
    const client = new DirectClient(db);
    // Seed through the shipped Session-4 repository so the store state is identical
    // (rows + projections), then read through main's implementation.
    const seeder = new SqliteContextRepository(client);
    await seeder.save(target);
    await seeder.save(source);
    db.exec({ sql: "UPDATE contexts SET tags = 'not-json' WHERE id = 'source'" });

    const mainRepo = new MainSqliteContextRepository(client);
    const related = await mainRepo.listRelated(source.id);
    // eslint-disable-next-line no-console
    console.log('MAIN sqlite listRelated(source):', JSON.stringify(related.map((o) => o.id)));
    expect(related.map((o) => o.id)).toEqual([]);
  });

  it('Dexie adapter returns [] for the identical two records', async () => {
    const table = new FakeTable();
    const repo = new IndexedDbContextRepository({ contexts: table } as unknown as ContextDatabase);
    await repo.save(target);
    await repo.save(source);
    // Corrupt the stored source record out-of-band (tags no longer a string array).
    const stored = table.rows.get('source');
    if (stored === undefined) {
      throw new Error('fixture failure');
    }
    table.rows.set('source', { ...stored, tags: 'not-json' as unknown as string[] });

    const related = await repo.listRelated(source.id);
    // eslint-disable-next-line no-console
    console.log('Dexie listRelated(source):', JSON.stringify(related.map((o) => o.id)));
    expect(related.map((o) => o.id)).toEqual([]);
  });
});
