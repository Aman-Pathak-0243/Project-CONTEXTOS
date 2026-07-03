import { type MetricEvent } from '@application';
import { type ContextRecord } from '../context-object-record';
import { type SqliteClientPort } from './sqlite-client-port';
import {
  isSqliteWorkerMessage,
  type SqliteOp,
  type SqliteRequest,
  type SqliteResultByOp,
  type SqliteSearchHit,
  type SqliteTagCountRow,
} from './sqlite-protocol';

/**
 * The minimal structural surface of a Worker the client needs — injectable so the RPC layer is
 * unit-testable with a scripted fake (ADR-0011 §8).
 */
export interface WorkerLike {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
  addEventListener(type: 'error', listener: (event: ErrorEvent) => void): void;
  terminate(): void;
}

type Pending = {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
};

/**
 * Main-thread RPC client for the SQLite Worker (ADR-0011): correlates requests to responses by id,
 * turns worker-reported failures into rejected promises with contract-level messages, and fails
 * every in-flight call if the worker itself dies. `start()` resolves only once the worker reports
 * the engine + OPFS pool are ready — or rejects on boot-error / timeout, which is the signal the
 * composition root uses to fall back to Dexie (never a dead end).
 */
export class SqliteWorkerClient implements SqliteClientPort {
  private nextRequestId = 1;
  private readonly pending = new Map<number, Pending>();
  private dead: Error | null = null;

  private constructor(private readonly worker: WorkerLike) {}

  static start(worker: WorkerLike, timeoutMs: number): Promise<SqliteWorkerClient> {
    const client = new SqliteWorkerClient(worker);
    return new Promise<SqliteWorkerClient>((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => {
        settle(() => {
          worker.terminate();
          reject(new Error(`SQLite worker did not become ready within ${timeoutMs}ms`));
        });
      }, timeoutMs);

      function settle(outcome: () => void): void {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          outcome();
        }
      }

      worker.addEventListener('message', (event: MessageEvent<unknown>) => {
        const message = event.data;
        if (!isSqliteWorkerMessage(message)) {
          return;
        }
        if (message.kind === 'ready') {
          settle(() => {
            resolve(client);
          });
        } else if (message.kind === 'boot-error') {
          settle(() => {
            worker.terminate();
            reject(new Error(`SQLite worker failed to start: ${message.error}`));
          });
        } else {
          client.handleResponse(message.id, message.ok, message);
        }
      });

      worker.addEventListener('error', (event: ErrorEvent) => {
        const failure = new Error(`SQLite worker crashed: ${event.message}`);
        client.fail(failure);
        settle(() => {
          reject(failure);
        });
      });
    });
  }

  /**
   * Terminate the worker and fail any in-flight (and all future) calls. Callers MUST invoke this
   * when abandoning the client after a successful start (e.g. a failed migration) — the worker
   * holds the OPFS SAHPool's exclusive file locks, and leaking it would deny SQLite to every other
   * tab for the rest of the page's life while nothing uses it.
   */
  dispose(reason = 'SQLite worker client disposed'): void {
    this.fail(new Error(reason));
  }

  async save(record: ContextRecord): Promise<null> {
    return this.call('save', { record });
  }

  async findById(contextId: string): Promise<ContextRecord | null> {
    return this.call('find-by-id', { contextId });
  }

  async delete(contextId: string): Promise<null> {
    return this.call('delete', { contextId });
  }

  async listAll(): Promise<ContextRecord[]> {
    return this.call('list-all', {});
  }

  async search(match: string, limit: number): Promise<SqliteSearchHit[]> {
    return this.call('search', { match, limit });
  }

  async listRelated(contextId: string, kind: string | null): Promise<ContextRecord[]> {
    return this.call('list-related', { contextId, kind });
  }

  async listBacklinks(contextId: string, kind: string | null): Promise<ContextRecord[]> {
    return this.call('list-backlinks', { contextId, kind });
  }

  async listTags(): Promise<SqliteTagCountRow[]> {
    return this.call('list-tags', {});
  }

  async listByTag(tag: string): Promise<ContextRecord[]> {
    return this.call('list-by-tag', { tag });
  }

  async recordEvent(event: MetricEvent): Promise<null> {
    return this.call('record-event', { event });
  }

  async listEvents(): Promise<MetricEvent[]> {
    return this.call('list-events', {});
  }

  async needsMigration(): Promise<boolean> {
    return this.call('needs-migration', {});
  }

  async migrate(
    records: ReadonlyArray<ContextRecord>,
    events: ReadonlyArray<MetricEvent>,
  ): Promise<null> {
    return this.call('migrate', { records, events });
  }

  private call<Op extends SqliteOp>(
    op: Op,
    payload: Omit<Extract<SqliteRequest, { op: Op }>, 'id' | 'op'>,
  ): Promise<SqliteResultByOp[Op]> {
    if (this.dead !== null) {
      return Promise.reject(this.dead);
    }
    const id = this.nextRequestId;
    this.nextRequestId += 1;
    return new Promise<SqliteResultByOp[Op]>((resolve, reject) => {
      // The worker is ours and typed end-to-end; the response payload is trusted structurally here
      // and every record is still re-validated at the domain boundary by the repository (fromRecord).
      this.pending.set(id, { resolve: (value) => resolve(value as SqliteResultByOp[Op]), reject });
      this.worker.postMessage({ id, op, ...payload });
    });
  }

  private handleResponse(
    id: number,
    ok: boolean,
    message: { result?: unknown; error?: string },
  ): void {
    const entry = this.pending.get(id);
    if (entry === undefined) {
      return;
    }
    this.pending.delete(id);
    if (ok) {
      entry.resolve(message.result);
    } else {
      entry.reject(new Error(message.error ?? 'SQLite worker reported an unknown error'));
    }
  }

  // Terminate the worker (idempotent) and reject everything in flight; the client is dead after.
  private fail(reason: Error): void {
    this.dead = reason;
    this.worker.terminate();
    for (const entry of this.pending.values()) {
      entry.reject(reason);
    }
    this.pending.clear();
  }
}
