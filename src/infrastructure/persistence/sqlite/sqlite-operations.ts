import { type MetricEvent } from '@application';
import { type ContextRecord } from '../context-object-record';
import {
  type SqliteOp,
  type SqliteRequest,
  type SqliteResultByOp,
  type SqliteSearchHit,
  type SqliteTagCountRow,
} from './sqlite-protocol';
import {
  contextRecordToBind,
  contextRecordToEdgeBinds,
  contextRecordToFtsBind,
  contextRecordToTagBinds,
  CREATE_SCHEMA_SQL,
  DELETE_CONTEXT_SQL,
  DELETE_EDGES_SQL,
  DELETE_FTS_SQL,
  DELETE_TAGS_SQL,
  EDGE_PROJECTION_FLAG_KEY,
  INSERT_EDGE_SQL,
  INSERT_EVENT_SQL,
  INSERT_FTS_SQL,
  INSERT_TAG_SQL,
  LIST_BACKLINKS_BY_KIND_SQL,
  LIST_BACKLINKS_SQL,
  LIST_BY_TAG_SQL,
  LIST_RELATED_BY_KIND_SQL,
  LIST_RELATED_SQL,
  LIST_TAGS_SQL,
  MIGRATION_FLAG_KEY,
  rowToContextRecord,
  rowToTagCountRow,
  SEARCH_CONTEXTS_SQL,
  SELECT_ALL_CONTEXTS_SQL,
  SELECT_CONTEXT_SQL,
  SELECT_EVENTS_SQL,
  SELECT_META_SQL,
  UPSERT_CONTEXT_SQL,
  UPSERT_META_SQL,
  WIPE_EDGES_SQL,
  WIPE_TAGS_SQL,
} from './sqlite-statements';

/**
 * The minimal structural surface of an sqlite-wasm `oo1` database handle that the operations need.
 * Declared here (instead of importing vendor types) so the same operation code runs identically
 * behind the OPFS-backed Worker database and an in-memory database in Node — which is how the
 * shared ContextRepository contract suite exercises the REAL engine in Vitest (ADR-0011 §8).
 */
export interface SqliteDatabaseLike {
  exec(options: {
    sql: string;
    bind?: Record<string, string | number | null>;
    rowMode?: 'object';
    resultRows?: unknown[];
  }): unknown;
  transaction(callback: () => void): unknown;
}

/**
 * Execute one protocol request against the database. All writes that touch both the source table
 * and its FTS5 projection are transactional, so the index can never drift from the rows (ADR-0011).
 * Rows read back are structurally validated; corrupt rows are skipped in list results and reported
 * as errors for direct fetches.
 */
export function createSqliteOperations(db: SqliteDatabaseLike): {
  execute: <Op extends SqliteOp>(
    request: Extract<SqliteRequest, { op: Op }>,
  ) => SqliteResultByOp[Op];
} {
  db.exec({ sql: CREATE_SCHEMA_SQL });

  /**
   * The single write choke-point (ADR-0012 §2): every row write — the `save` op AND every row the
   * one-time Dexie `migrate` op copies in — maintains all three projections (FTS, edges, tags) in
   * whatever transaction the caller opened. Landing the projection steps anywhere else would let
   * migrated rows slip in unprojected (the backfill flag commits before the migration runs).
   */
  function saveRecord(record: ContextRecord): void {
    db.exec({ sql: UPSERT_CONTEXT_SQL, bind: contextRecordToBind(record) });
    db.exec({ sql: DELETE_FTS_SQL, bind: { $id: record.id } });
    db.exec({ sql: INSERT_FTS_SQL, bind: contextRecordToFtsBind(record) });
    writeProjections(record);
  }

  function writeProjections(record: ContextRecord): void {
    db.exec({ sql: DELETE_EDGES_SQL, bind: { $id: record.id } });
    for (const bind of contextRecordToEdgeBinds(record)) {
      db.exec({ sql: INSERT_EDGE_SQL, bind });
    }
    db.exec({ sql: DELETE_TAGS_SQL, bind: { $id: record.id } });
    for (const bind of contextRecordToTagBinds(record)) {
      db.exec({ sql: INSERT_TAG_SQL, bind });
    }
  }

  function insertEvent(event: MetricEvent): void {
    db.exec({ sql: INSERT_EVENT_SQL, bind: { $event: JSON.stringify(event) } });
  }

  function hasMetaFlag(key: string): boolean {
    const rows: unknown[] = [];
    db.exec({
      sql: SELECT_META_SQL,
      bind: { $key: key },
      rowMode: 'object',
      resultRows: rows,
    });
    return rows.length > 0;
  }

  function readMigrationFlag(): boolean {
    return hasMetaFlag(MIGRATION_FLAG_KEY);
  }

  /**
   * One-time JSON→edge-table backfill (ADR-0012 §3): atomic (the flag commits with the data),
   * idempotent (re-running is a no-op), and total — structurally corrupt rows are skipped and the
   * bind builders dedupe, so no single bad row can abort the transaction and pin the app to the
   * fallback store. Rows written after this (including Dexie-migrated ones) are covered by
   * saveRecord's projection maintenance.
   */
  function backfillEdgeProjections(): void {
    db.transaction(() => {
      if (hasMetaFlag(EDGE_PROJECTION_FLAG_KEY)) {
        return;
      }
      db.exec({ sql: WIPE_EDGES_SQL });
      db.exec({ sql: WIPE_TAGS_SQL });
      const rows: unknown[] = [];
      db.exec({ sql: SELECT_ALL_CONTEXTS_SQL, rowMode: 'object', resultRows: rows });
      for (const row of rows) {
        const record = rowToContextRecord(row);
        if (record === null) {
          continue; // Structurally corrupt row: skipped, same degrade posture as every read.
        }
        for (const bind of contextRecordToEdgeBinds(record)) {
          db.exec({ sql: INSERT_EDGE_SQL, bind });
        }
        for (const bind of contextRecordToTagBinds(record)) {
          db.exec({ sql: INSERT_TAG_SQL, bind });
        }
      }
      db.exec({ sql: UPSERT_META_SQL, bind: { $key: EDGE_PROJECTION_FLAG_KEY, $value: 'done' } });
    });
  }

  backfillEdgeProjections();

  function listRecords(
    sql: string,
    bind?: Record<string, string | number | null>,
  ): ContextRecord[] {
    const rows: unknown[] = [];
    db.exec(
      bind === undefined
        ? { sql, rowMode: 'object', resultRows: rows }
        : { sql, bind, rowMode: 'object', resultRows: rows },
    );
    const records: ContextRecord[] = [];
    for (const row of rows) {
      const record = rowToContextRecord(row);
      if (record !== null) {
        records.push(record);
      }
      // A structurally corrupt row is skipped (defensive degrade), mirroring the Dexie adapter.
    }
    return records;
  }

  const handlers: {
    [Op in SqliteOp]: (request: Extract<SqliteRequest, { op: Op }>) => SqliteResultByOp[Op];
  } = {
    save: (request) => {
      db.transaction(() => {
        saveRecord(request.record);
      });
      return null;
    },

    'find-by-id': (request) => {
      const rows: unknown[] = [];
      db.exec({
        sql: SELECT_CONTEXT_SQL,
        bind: { $id: request.contextId },
        rowMode: 'object',
        resultRows: rows,
      });
      if (rows.length === 0) {
        return null;
      }
      const record = rowToContextRecord(rows[0]);
      if (record === null) {
        throw new Error(`Corrupt Context Object record "${request.contextId}"`);
      }
      return record;
    },

    delete: (request) => {
      db.transaction(() => {
        db.exec({ sql: DELETE_CONTEXT_SQL, bind: { $id: request.contextId } });
        db.exec({ sql: DELETE_FTS_SQL, bind: { $id: request.contextId } });
        // The id's OWN projections go with it; edges other rows point at the deleted id stay,
        // mirroring the JSON truth on their source rows — reads skip them via the contexts join.
        db.exec({ sql: DELETE_EDGES_SQL, bind: { $id: request.contextId } });
        db.exec({ sql: DELETE_TAGS_SQL, bind: { $id: request.contextId } });
      });
      return null;
    },

    'list-all': () => listRecords(SELECT_ALL_CONTEXTS_SQL),

    'list-related': (request) =>
      request.kind === null
        ? listRecords(LIST_RELATED_SQL, { $id: request.contextId })
        : listRecords(LIST_RELATED_BY_KIND_SQL, { $id: request.contextId, $kind: request.kind }),

    'list-backlinks': (request) =>
      request.kind === null
        ? listRecords(LIST_BACKLINKS_SQL, { $id: request.contextId })
        : listRecords(LIST_BACKLINKS_BY_KIND_SQL, { $id: request.contextId, $kind: request.kind }),

    'list-tags': () => {
      const rows: unknown[] = [];
      db.exec({ sql: LIST_TAGS_SQL, rowMode: 'object', resultRows: rows });
      const tagCounts: SqliteTagCountRow[] = [];
      for (const row of rows) {
        const tagCount = rowToTagCountRow(row);
        if (tagCount !== null) {
          tagCounts.push(tagCount);
        }
      }
      return tagCounts;
    },

    'list-by-tag': (request) => listRecords(LIST_BY_TAG_SQL, { $tag: request.tag }),

    search: (request) => {
      const rows: unknown[] = [];
      db.exec({
        sql: SEARCH_CONTEXTS_SQL,
        bind: { $match: request.match, $limit: request.limit },
        rowMode: 'object',
        resultRows: rows,
      });
      const hits: SqliteSearchHit[] = [];
      for (const row of rows) {
        const record = rowToContextRecord(row);
        const score = (row as { score?: unknown }).score;
        if (record !== null && typeof score === 'number') {
          hits.push({ record, score });
        }
      }
      return hits;
    },

    'record-event': (request) => {
      insertEvent(request.event);
      return null;
    },

    'list-events': () => {
      const rows: unknown[] = [];
      db.exec({ sql: SELECT_EVENTS_SQL, rowMode: 'object', resultRows: rows });
      const events: MetricEvent[] = [];
      for (const row of rows) {
        const raw = (row as { event?: unknown }).event;
        if (typeof raw !== 'string') {
          continue;
        }
        try {
          const parsed: unknown = JSON.parse(raw);
          // Stored rows are untrusted (SECURITY.md): a tampered/corrupt event must degrade to a
          // skip, never poison every future North Star snapshot with a crash in computeNorthStar.
          if (isMetricEventShape(parsed)) {
            events.push(parsed);
          }
        } catch {
          // A corrupt event row is skipped rather than breaking measurement (defensive degrade).
        }
      }
      return events;
    },

    'needs-migration': () => !readMigrationFlag(),

    migrate: (request) => {
      db.transaction(() => {
        if (readMigrationFlag()) {
          return; // Another boot already migrated; the flag commits atomically with the data.
        }
        for (const record of request.records) {
          saveRecord(record);
        }
        for (const event of request.events) {
          insertEvent(event);
        }
        db.exec({ sql: UPSERT_META_SQL, bind: { $key: MIGRATION_FLAG_KEY, $value: 'done' } });
      });
      return null;
    },
  };

  return {
    execute: (request) => handlers[request.op](request),
  };
}

/**
 * Structural check for a stored metric event (untrusted at rest). computeNorthStar switches on
 * `kind` and ignores unknown kinds, so a string `kind` is the only load-bearing requirement.
 */
export function isMetricEventShape(value: unknown): value is MetricEvent {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { kind?: unknown }).kind === 'string'
  );
}
