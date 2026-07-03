import { beforeEach, describe, expect, it } from 'vitest';
import { UpdateContext } from './update-context';
import { contextIdFromTrusted } from '@domain';
import { InMemoryContextRepository } from '@infrastructure/persistence/in-memory-context-repository';
import { aContextObject } from '@test-support/context-object-builder';
import { FixedClock } from '@test-support/fixed-clock';

describe('UpdateContext', () => {
  let repository: InMemoryContextRepository;
  let clock: FixedClock;
  let update: UpdateContext;

  beforeEach(async () => {
    repository = new InMemoryContextRepository();
    clock = new FixedClock('2026-07-03T09:00:00.000Z');
    update = new UpdateContext({ repository, clock });
    await repository.save(
      aContextObject({
        id: 'ctx-1',
        title: 'Original title',
        body: 'Original body',
        tags: ['wasm'],
        relationships: [{ kind: 'relates-to', targetId: 'ctx-2' }],
        createdAt: '2026-07-02T12:00:00.000Z',
      }),
    );
  });

  it('edits title, body and tags, and persists the new value with a bumped updatedAt', async () => {
    const result = await update.execute({
      id: contextIdFromTrusted('ctx-1'),
      title: 'Revised title',
      body: 'Revised body',
      tags: ['opfs', 'sqlite'],
    });

    expect(result.ok).toBe(true);
    const stored = await repository.findById(contextIdFromTrusted('ctx-1'));
    expect(stored?.title).toBe('Revised title');
    expect(stored?.body).toBe('Revised body');
    expect(stored?.tags).toEqual(['opfs', 'sqlite']);
    expect(stored?.updatedAt).toBe(clock.now());
  });

  it('preserves createdAt, provenance and relationships across an edit', async () => {
    const result = await update.execute({
      id: contextIdFromTrusted('ctx-1'),
      title: 'Revised',
      body: '',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.createdAt).toBe('2026-07-02T12:00:00.000Z');
      expect(result.value.provenance.capturedAt).toBe('2026-07-02T12:00:00.000Z');
      expect(result.value.relationships).toHaveLength(1);
    }
  });

  it('keeps the existing tags when the command omits them', async () => {
    const result = await update.execute({
      id: contextIdFromTrusted('ctx-1'),
      title: 'Revised',
      body: '',
    });

    expect(result.ok).toBe(true);
    const stored = await repository.findById(contextIdFromTrusted('ctx-1'));
    expect(stored?.tags).toEqual(['wasm']);
  });

  it('replaces the tags with an explicitly empty list', async () => {
    const result = await update.execute({
      id: contextIdFromTrusted('ctx-1'),
      title: 'Revised',
      body: '',
      tags: [],
    });

    expect(result.ok).toBe(true);
    const stored = await repository.findById(contextIdFromTrusted('ctx-1'));
    expect(stored?.tags).toEqual([]);
  });

  it('returns NOT_FOUND when the object no longer exists', async () => {
    const result = await update.execute({
      id: contextIdFromTrusted('ctx-missing'),
      title: 'T',
      body: '',
    });
    expect(!result.ok && result.error.code).toBe('NOT_FOUND');
  });

  it('rejects an invalid tag and persists nothing', async () => {
    const result = await update.execute({
      id: contextIdFromTrusted('ctx-1'),
      title: 'Revised',
      body: '',
      tags: ['x'.repeat(41)],
    });

    expect(result.ok).toBe(false);
    const stored = await repository.findById(contextIdFromTrusted('ctx-1'));
    expect(stored?.title).toBe('Original title');
  });

  it('rejects an empty title and persists nothing', async () => {
    const result = await update.execute({
      id: contextIdFromTrusted('ctx-1'),
      title: '  ',
      body: '',
    });
    expect(!result.ok && result.error.code).toBe('VALIDATION_ERROR');
    const stored = await repository.findById(contextIdFromTrusted('ctx-1'));
    expect(stored?.title).toBe('Original title');
  });
});
