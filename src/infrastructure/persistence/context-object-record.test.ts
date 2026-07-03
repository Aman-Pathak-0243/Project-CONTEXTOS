import { describe, expect, it } from 'vitest';
import { fromRecord, toRecord } from './context-object-record';
import { aContextObject } from '@test-support/context-object-builder';

describe('context-object record mapping', () => {
  it('round-trips a Context Object through toRecord/fromRecord', () => {
    const original = aContextObject({
      id: 'ctx-1',
      title: 'Auth spike',
      body: 'OPFS + WASM investigation',
      source: 'session',
      rationale: 'informs ADR-0004',
      tags: ['wasm', 'opfs'],
      relationships: [{ kind: 'relates-to', targetId: 'ctx-2' }],
    });

    const restored = fromRecord(toRecord(original));
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.value).toEqual(original);
    }
  });

  it('projects a lower-cased searchText for future FTS indexing', () => {
    const record = toRecord(aContextObject({ title: 'Hello WORLD', body: 'Body Text' }));
    expect(record.searchText).toContain('hello world');
  });

  it('rejects a record with an unknown status (boundary validation)', () => {
    const record = { ...toRecord(aContextObject()), status: 'deleted' };
    expect(fromRecord(record).ok).toBe(false);
  });

  it('rejects a record with a malformed timestamp', () => {
    const record = { ...toRecord(aContextObject()), createdAt: 'not-a-date' };
    expect(fromRecord(record).ok).toBe(false);
  });
});
