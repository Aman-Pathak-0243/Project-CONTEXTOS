import { describe, expect, it } from 'vitest';
import { createAppServices } from './composition-root';

/**
 * The composition root wires real adapters into the use cases. Under jsdom there is no Worker/OPFS
 * (the SQLite precheck rules itself out without ever constructing a worker) and no IndexedDB, so it
 * exercises the graceful in-memory fallback branch (never a dead end) and proves the wired
 * capture→retrieve flow works end-to-end through the real object graph. The SQLite and Dexie
 * branches are exercised in real browsers by the Playwright E2E (Chromium/Firefox → sqlite,
 * WebKit ephemeral → indexeddb).
 */
describe('createAppServices', () => {
  it('falls back to the in-memory store when neither OPFS nor IndexedDB is available', async () => {
    expect((await createAppServices()).storeKind).toBe('in-memory');
  });

  it('wires a working capture → retrieve flow', async () => {
    const services = await createAppServices();
    const captured = await services.captureContext.execute({
      title: 'Wiring check',
      body: 'composition root smoke test',
    });
    expect(captured.ok).toBe(true);

    const session = await services.retrieveContext.execute({ text: 'wiring' });
    expect(session.matches[0]?.object.title).toBe('Wiring check');
  });
});
