import Dexie from 'dexie';
import { type ContextRepository, type MetricsSink } from '@application';
import { ContextDatabase } from '../context-database';
import { fromRecord } from '../context-object-record';
import { SqliteContextRepository } from './sqlite-context-repository';
import { SqliteMetricsSink } from './sqlite-metrics-sink';
import { isMetricEventShape } from './sqlite-operations';
import { SqliteWorkerClient } from './sqlite-worker-client';

/** The wired primary store: both adapters share one Worker-backed SQLite database (ADR-0011). */
export interface SqliteStore {
  readonly repository: ContextRepository;
  readonly metrics: MetricsSink;
}

/**
 * Bounded worker-boot wait. Covers the lazy engine fetch (~475 KB gzip incl. loader, then cached)
 * and the OPFS SAHPool install; on a pathological hang the composition root falls back to Dexie
 * rather than blocking the app (Permanent Runnable Rule).
 */
const BOOT_TIMEOUT_MS = 8_000;

/**
 * Separate bound for the post-ready phase (migration check + one-time Dexie read/copy). A wedged
 * IndexedDB backend — a real browser-profile failure mode where open() never settles — must fall
 * back to Dexie(-in-memory) instead of leaving the user on the static loading placeholder forever.
 */
const MIGRATION_TIMEOUT_MS = 10_000;

async function withDeadline<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${what} did not complete within ${ms}ms`));
    }, ms);
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Cheap capability precheck. Deliberately optimistic: WebKit ephemeral sessions expose
 * `navigator.storage.getDirectory` and still refuse OPFS at runtime (see the S02 spike addendum),
 * so presence checks only rule environments OUT — the real attempt inside the worker is the test.
 */
export function canAttemptSqlite(): boolean {
  try {
    return (
      typeof Worker !== 'undefined' &&
      typeof WebAssembly !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      typeof navigator.storage?.getDirectory === 'function'
    );
  } catch {
    return false;
  }
}

/**
 * Boot the SQLite-primary store (ADR-0011): spawn the dedicated worker (the engine loads lazily
 * inside it, only after the precheck passed), wait for OPFS readiness, then run the one-time
 * Dexie → SQLite migration so knowledge captured before the promotion is never lost. Throws on any
 * failure — the composition root catches and falls back to Dexie (never a dead end).
 */
export async function startSqliteStore(): Promise<SqliteStore> {
  const worker = new Worker(new URL('./sqlite-worker.ts', import.meta.url), { type: 'module' });
  const client = await SqliteWorkerClient.start(worker, BOOT_TIMEOUT_MS);

  try {
    await withDeadline(runMigrationIfNeeded(client), MIGRATION_TIMEOUT_MS, 'Dexie migration');
  } catch (error) {
    // The worker booted but the store could not be made whole. Release it — it holds the SAHPool's
    // exclusive OPFS locks, and a leaked worker would deny SQLite to every other tab while this
    // one runs on the Dexie fallback (where the data still lives, so falling back is safe).
    client.dispose('SQLite store abandoned after a failed boot step');
    throw error;
  }

  return {
    repository: new SqliteContextRepository(client),
    metrics: new SqliteMetricsSink(client),
  };
}

async function runMigrationIfNeeded(client: SqliteWorkerClient): Promise<void> {
  if (await client.needsMigration()) {
    await migrateFromDexie(client);
  }
}

/**
 * Copy every Context Object and metric event from the Session-1 IndexedDB store into SQLite, in one
 * SQLite transaction that also sets the migration flag (atomic + idempotent — see ADR-0011 §6).
 * Rows are validated before they travel: a structurally corrupt Dexie row is skipped (it stays in
 * Dexie; same degrade posture as reads) rather than failing the transaction — one bad row must not
 * pin the app to the fallback store forever. The Dexie data is left in place untouched as cheap
 * insurance; its removal is recorded as debt. A migration failure propagates: falling back to Dexie
 * (where the data still lives) is safer than starting SQLite empty and making captured knowledge
 * invisible.
 */
async function migrateFromDexie(client: SqliteWorkerClient): Promise<void> {
  if (!(await Dexie.exists('contextos'))) {
    await client.migrate([], []); // Nothing to move; still set the flag so we never check again.
    return;
  }
  const db = new ContextDatabase();
  try {
    const records = (await db.contexts.toArray()).filter((record) => fromRecord(record).ok);
    const events = (await db.events.toArray())
      .map((row) => row.event)
      .filter((event) => isMetricEventShape(event));
    await client.migrate(records, events);
  } finally {
    db.close();
  }
}
