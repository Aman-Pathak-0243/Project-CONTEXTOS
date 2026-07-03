import { afterEach, describe, expect, it, vi } from 'vitest';
import { SqliteWorkerClient, type WorkerLike } from './sqlite-worker-client';

/** A scripted stand-in for the SQLite Worker: records outbound messages, emits inbound ones. */
class FakeWorker implements WorkerLike {
  readonly sent: unknown[] = [];
  terminated = false;
  private messageListeners: Array<(event: MessageEvent<unknown>) => void> = [];
  private errorListeners: Array<(event: ErrorEvent) => void> = [];

  postMessage(message: unknown): void {
    this.sent.push(message);
  }

  addEventListener(type: 'message' | 'error', listener: unknown): void {
    if (type === 'message') {
      this.messageListeners.push(listener as (event: MessageEvent<unknown>) => void);
    } else {
      this.errorListeners.push(listener as (event: ErrorEvent) => void);
    }
  }

  terminate(): void {
    this.terminated = true;
  }

  emit(message: unknown): void {
    for (const listener of this.messageListeners) {
      listener({ data: message } as MessageEvent<unknown>);
    }
  }

  emitError(message: string): void {
    for (const listener of this.errorListeners) {
      listener({ message } as ErrorEvent);
    }
  }
}

async function startedClient(): Promise<{ worker: FakeWorker; client: SqliteWorkerClient }> {
  const worker = new FakeWorker();
  const starting = SqliteWorkerClient.start(worker, 1_000);
  worker.emit({ kind: 'ready' });
  return { worker, client: await starting };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('SqliteWorkerClient.start', () => {
  it('resolves when the worker reports ready', async () => {
    const { client } = await startedClient();
    expect(client).toBeInstanceOf(SqliteWorkerClient);
  });

  it('rejects and terminates the worker on boot-error (the fallback signal)', async () => {
    const worker = new FakeWorker();
    const starting = SqliteWorkerClient.start(worker, 1_000);
    worker.emit({ kind: 'boot-error', error: 'UnknownError: OPFS unavailable' });
    await expect(starting).rejects.toThrow(/OPFS unavailable/);
    expect(worker.terminated).toBe(true);
  });

  it('rejects and terminates the worker when boot exceeds the timeout', async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker();
    const starting = SqliteWorkerClient.start(worker, 1_000);
    const expectation = expect(starting).rejects.toThrow(/did not become ready/);
    await vi.advanceTimersByTimeAsync(1_001);
    await expectation;
    expect(worker.terminated).toBe(true);
  });

  it('ignores unrecognised messages while waiting (untrusted boundary)', async () => {
    const worker = new FakeWorker();
    const starting = SqliteWorkerClient.start(worker, 1_000);
    worker.emit('garbage');
    worker.emit({ kind: 'response' }); // malformed: no id/ok
    worker.emit({ kind: 'ready' });
    await expect(starting).resolves.toBeInstanceOf(SqliteWorkerClient);
  });
});

describe('SqliteWorkerClient requests', () => {
  it('correlates out-of-order responses to their requests by id', async () => {
    const { worker, client } = await startedClient();
    const first = client.needsMigration();
    const second = client.listEvents();
    const [firstId, secondId] = worker.sent.map((m) => (m as { id: number }).id);
    worker.emit({ kind: 'response', id: secondId, ok: true, result: [] });
    worker.emit({ kind: 'response', id: firstId, ok: true, result: true });
    expect(await first).toBe(true);
    expect(await second).toEqual([]);
  });

  it('rejects a call when the worker reports an operation error', async () => {
    const { worker, client } = await startedClient();
    const finding = client.findById('ctx-1');
    const id = (worker.sent[0] as { id: number }).id;
    worker.emit({
      kind: 'response',
      id,
      ok: false,
      error: 'Corrupt Context Object record "ctx-1"',
    });
    await expect(finding).rejects.toThrow(/Corrupt Context Object record/);
  });

  it('fails all in-flight and future calls (and terminates) when the worker crashes', async () => {
    const { worker, client } = await startedClient();
    const inFlight = client.listAll();
    worker.emitError('worker exploded');
    await expect(inFlight).rejects.toThrow(/worker crashed/);
    await expect(client.listAll()).rejects.toThrow(/worker crashed/);
    expect(worker.terminated).toBe(true);
  });

  it('dispose() terminates the worker and fails in-flight and future calls', async () => {
    const { worker, client } = await startedClient();
    const inFlight = client.listAll();
    client.dispose('SQLite store abandoned after a failed boot step');
    await expect(inFlight).rejects.toThrow(/abandoned after a failed boot step/);
    await expect(client.needsMigration()).rejects.toThrow(/abandoned/);
    expect(worker.terminated).toBe(true);
  });

  it('sends the protocol shape the worker expects', async () => {
    const { worker, client } = await startedClient();
    void client.search('"database"', 20);
    expect(worker.sent[0]).toEqual({ id: 1, op: 'search', match: '"database"', limit: 20 });
  });
});
