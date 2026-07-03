import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { isSqliteRequest, type SqliteWorkerMessage } from './sqlite-protocol';
import { createSqliteOperations, type SqliteDatabaseLike } from './sqlite-operations';

/**
 * The dedicated SQLite Worker (ADR-0011): loads the sqlite-wasm engine, installs the OPFS SAHPool
 * VFS (Worker-only by spec; no COOP/COEP needed), opens the database, and serves the typed request
 * protocol. All storage work happens off the main thread. This file is a thin shell — every
 * decision it makes lives in the unit-tested sqlite-operations / sqlite-statements modules — and it
 * is exercised end-to-end by the Playwright E2E on Chromium and Firefox (ADR-0011 §8).
 *
 * The project compiles with the DOM lib (no WebWorker lib), so the worker global is narrowed to the
 * minimal structural surface used here rather than DedicatedWorkerGlobalScope.
 */
interface WorkerScope {
  postMessage(message: unknown): void;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
}

const scope = self as unknown as WorkerScope;

function post(message: SqliteWorkerMessage): void {
  scope.postMessage(message);
}

const DATABASE_FILE = '/contextos.db';

async function boot(): Promise<void> {
  try {
    const sqlite3 = await sqlite3InitModule();
    const poolUtil = await sqlite3.installOpfsSAHPoolVfs({ name: 'contextos-pool' });
    const db = new poolUtil.OpfsSAHPoolDb(DATABASE_FILE) as unknown as SqliteDatabaseLike;
    const operations = createSqliteOperations(db);

    scope.onmessage = (event: MessageEvent<unknown>) => {
      const request = event.data;
      if (!isSqliteRequest(request)) {
        // Untrusted boundary: a malformed message with a correlatable id is REJECTED (so no caller
        // can await forever); without an id there is nothing to correlate — dropped.
        const id = (request as { id?: unknown } | null)?.id;
        if (typeof id === 'number') {
          post({ kind: 'response', id, ok: false, error: 'Unrecognised SQLite worker request' });
        }
        return;
      }
      try {
        post({ kind: 'response', id: request.id, ok: true, result: operations.execute(request) });
      } catch (error) {
        // Provider-specific failures are flattened to contract-level messages (ADR-0004 §1).
        post({ kind: 'response', id: request.id, ok: false, error: describe(error) });
      }
    };

    post({ kind: 'ready' });
  } catch (error) {
    // OPFS unavailable (e.g. WebKit ephemeral sessions), pool contended by another tab, or the
    // engine failed to load — the composition root falls back to Dexie on this signal.
    post({ kind: 'boot-error', error: describe(error) });
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

void boot();
