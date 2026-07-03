import { describe, expect, it } from 'vitest';
import { createContextId, contextIdFromTrusted } from './context-id';
import { createTimestamp, compareTimestamps } from './timestamp';
import { createTag } from './tag';
import { createStatus } from './status';
import { createRelationship } from './relationship';
import { createProvenance } from './provenance';

describe('createContextId', () => {
  it('rejects an empty id', () => {
    expect(createContextId('   ').ok).toBe(false);
  });

  it('trims and accepts a non-empty id', () => {
    const result = createContextId('  abc  ');
    expect(result.ok && result.value).toBe('abc');
  });

  it('contextIdFromTrusted throws on an invalid id (programmer error)', () => {
    expect(() => contextIdFromTrusted('')).toThrow();
  });
});

describe('createTimestamp', () => {
  it('rejects a non-ISO string', () => {
    expect(createTimestamp('not a date').ok).toBe(false);
  });

  it('accepts an ISO-8601 instant', () => {
    expect(createTimestamp('2026-07-02T12:00:00.000Z').ok).toBe(true);
  });

  it('orders earlier before later', () => {
    const a = createTimestamp('2026-07-01T00:00:00.000Z');
    const b = createTimestamp('2026-07-02T00:00:00.000Z');
    if (a.ok && b.ok) {
      expect(compareTimestamps(a.value, b.value)).toBeLessThan(0);
      expect(compareTimestamps(b.value, a.value)).toBeGreaterThan(0);
      expect(compareTimestamps(a.value, a.value)).toBe(0);
    }
  });
});

describe('createTag', () => {
  it('normalises to lower-case and trims', () => {
    const result = createTag('  WASM  ');
    expect(result.ok && result.value).toBe('wasm');
  });

  it('rejects an empty tag', () => {
    expect(createTag('   ').ok).toBe(false);
  });
});

describe('createStatus', () => {
  it('accepts a known status', () => {
    expect(createStatus('archived').ok).toBe(true);
  });

  it('rejects an unknown status', () => {
    expect(createStatus('deleted').ok).toBe(false);
  });
});

describe('createRelationship', () => {
  it('rejects an unknown kind', () => {
    const target = createContextId('ctx-2');
    if (target.ok) {
      expect(createRelationship('mentions', target.value).ok).toBe(false);
    }
  });

  it('accepts a known kind', () => {
    const target = createContextId('ctx-2');
    if (target.ok) {
      const rel = createRelationship('depends-on', target.value);
      expect(rel.ok && rel.value.kind).toBe('depends-on');
    }
  });
});

describe('createProvenance', () => {
  it('requires a source', () => {
    const at = createTimestamp('2026-07-02T12:00:00.000Z');
    if (at.ok) {
      expect(createProvenance({ source: '   ', capturedAt: at.value }).ok).toBe(false);
    }
  });

  it('keeps an optional rationale absent when not provided', () => {
    const at = createTimestamp('2026-07-02T12:00:00.000Z');
    if (at.ok) {
      const result = createProvenance({ source: 'manual', capturedAt: at.value });
      expect(result.ok && 'rationale' in result.value).toBe(false);
    }
  });
});
