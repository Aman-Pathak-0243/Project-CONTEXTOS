import { describe, expect, it } from 'vitest';
import {
  createContextObject,
  updateContextObject,
  MAX_BODY_LENGTH,
  MAX_TITLE_LENGTH,
  type ContextObject,
} from './context-object';
import { contextIdFromTrusted } from '../values/context-id';
import { createProvenance } from '../values/provenance';
import { createRelationship, type Relationship } from '../values/relationship';
import { createTimestamp, type Timestamp } from '../values/timestamp';
import { createTag, type Tag } from '../values/tag';

function ts(iso: string): Timestamp {
  const result = createTimestamp(iso);
  if (!result.ok) {
    throw new Error('bad test timestamp');
  }
  return result.value;
}

function tag(raw: string): Tag {
  const result = createTag(raw);
  if (!result.ok) {
    throw new Error('bad test tag');
  }
  return result.value;
}

const at = ts('2026-07-02T12:00:00.000Z');

function baseInput() {
  const provenance = createProvenance({ source: 'manual', capturedAt: at });
  if (!provenance.ok) {
    throw new Error('bad provenance');
  }
  return {
    id: contextIdFromTrusted('ctx-1'),
    title: 'Auth spike notes',
    body: 'We investigated OPFS and WASM for local storage.',
    provenance: provenance.value,
    createdAt: at,
    updatedAt: at,
  };
}

describe('createContextObject', () => {
  it('creates a valid Context Object with defaults', () => {
    const result = createContextObject(baseInput());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.title).toBe('Auth spike notes');
      expect(result.value.status).toBe('active');
      expect(result.value.tags).toEqual([]);
      expect(result.value.relationships).toEqual([]);
    }
  });

  it('rejects a Context Object with an empty title', () => {
    const result = createContextObject({ ...baseInput(), title: '   ' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.field).toBe('title');
    }
  });

  it('trims the title', () => {
    const result = createContextObject({ ...baseInput(), title: '  Padded  ' });
    expect(result.ok && result.value.title).toBe('Padded');
  });

  it('rejects a title longer than the maximum', () => {
    const result = createContextObject({ ...baseInput(), title: 'x'.repeat(MAX_TITLE_LENGTH + 1) });
    expect(result.ok).toBe(false);
  });

  it('rejects a body longer than the maximum', () => {
    const result = createContextObject({ ...baseInput(), body: 'x'.repeat(MAX_BODY_LENGTH + 1) });
    expect(result.ok).toBe(false);
  });

  it('enforces the invariant that updatedAt is not earlier than createdAt', () => {
    const earlier = ts('2026-07-01T00:00:00.000Z');
    const result = createContextObject({ ...baseInput(), updatedAt: earlier });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.field).toBe('updatedAt');
    }
  });

  it('de-duplicates tags', () => {
    const result = createContextObject({
      ...baseInput(),
      tags: [tag('wasm'), tag('wasm'), tag('opfs')],
    });
    expect(result.ok && result.value.tags).toEqual([tag('wasm'), tag('opfs')]);
  });

  it('rejects a relationship pointing at the object itself', () => {
    const result = createContextObject({
      ...baseInput(),
      relationships: [rel('relates-to', 'ctx-1')],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.field).toBe('relationships');
    }
  });
});

function rel(kind: string, targetId: string): Relationship {
  const result = createRelationship(kind, contextIdFromTrusted(targetId));
  if (!result.ok) {
    throw new Error('bad test relationship');
  }
  return result.value;
}

function existing(): ContextObject {
  const created = createContextObject({ ...baseInput(), tags: [tag('wasm')] });
  if (!created.ok) {
    throw new Error('bad test object');
  }
  return created.value;
}

const later = ts('2026-07-03T09:00:00.000Z');

describe('updateContextObject', () => {
  it('produces a new value with the changed facets and the new updatedAt', () => {
    const result = updateContextObject(
      existing(),
      { title: 'Revised title', body: 'Revised body' },
      later,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.title).toBe('Revised title');
      expect(result.value.body).toBe('Revised body');
      expect(result.value.updatedAt).toBe(later);
    }
  });

  it('preserves identity, createdAt, provenance and status by construction', () => {
    const before = existing();
    const result = updateContextObject(before, { title: 'Revised' }, later);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.id).toBe(before.id);
      expect(result.value.createdAt).toBe(before.createdAt);
      expect(result.value.provenance).toBe(before.provenance);
      expect(result.value.status).toBe(before.status);
    }
  });

  it('keeps every omitted facet unchanged', () => {
    const before = existing();
    const result = updateContextObject(before, {}, later);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.title).toBe(before.title);
      expect(result.value.body).toBe(before.body);
      expect(result.value.tags).toEqual(before.tags);
      expect(result.value.relationships).toEqual(before.relationships);
    }
  });

  it('re-enforces the invariants, rejecting an empty title', () => {
    const result = updateContextObject(existing(), { title: '   ' }, later);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.field).toBe('title');
    }
  });

  it('clamps an updatedAt earlier than createdAt to createdAt (a backwards clock cannot brick editing)', () => {
    const before = existing();
    const result = updateContextObject(before, { title: 'Ok' }, ts('2026-07-01T00:00:00.000Z'));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.updatedAt).toBe(before.createdAt);
    }
  });

  it('de-duplicates relationships when edges are appended', () => {
    const edge = rel('relates-to', 'ctx-2');
    const result = updateContextObject(existing(), { relationships: [edge, edge] }, later);
    expect(result.ok && result.value.relationships).toEqual([edge]);
  });
});
