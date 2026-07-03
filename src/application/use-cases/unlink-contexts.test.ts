import { beforeEach, describe, expect, it } from 'vitest';
import { UnlinkContexts } from './unlink-contexts';
import { contextIdFromTrusted } from '@domain';
import { InMemoryContextRepository } from '@infrastructure/persistence/in-memory-context-repository';
import { aContextObject } from '@test-support/context-object-builder';
import { FixedClock } from '@test-support/fixed-clock';

describe('UnlinkContexts', () => {
  let repository: InMemoryContextRepository;
  let clock: FixedClock;
  let unlink: UnlinkContexts;

  beforeEach(async () => {
    repository = new InMemoryContextRepository();
    clock = new FixedClock('2026-07-03T09:00:00.000Z');
    unlink = new UnlinkContexts({ repository, clock });
    await repository.save(
      aContextObject({
        id: 'ctx-a',
        title: 'Source',
        createdAt: '2026-07-02T12:00:00.000Z',
        relationships: [
          { kind: 'relates-to', targetId: 'ctx-b' },
          { kind: 'depends-on', targetId: 'ctx-b' },
        ],
      }),
    );
  });

  it('removes exactly the matching edge (same target, other kind survives)', async () => {
    const result = await unlink.execute({
      sourceId: contextIdFromTrusted('ctx-a'),
      targetId: contextIdFromTrusted('ctx-b'),
      kind: 'relates-to',
    });

    expect(result.ok).toBe(true);
    const source = await repository.findById(contextIdFromTrusted('ctx-a'));
    expect(source?.relationships).toEqual([{ kind: 'depends-on', targetId: 'ctx-b' }]);
    expect(source?.updatedAt).toBe(clock.now());
  });

  it('is a no-op for an absent edge: the unchanged object is returned and updatedAt stays put', async () => {
    const result = await unlink.execute({
      sourceId: contextIdFromTrusted('ctx-a'),
      targetId: contextIdFromTrusted('ctx-never-linked'),
      kind: 'relates-to',
    });

    expect(result.ok).toBe(true);
    const source = await repository.findById(contextIdFromTrusted('ctx-a'));
    expect(source?.relationships).toHaveLength(2);
    expect(source?.updatedAt).toBe('2026-07-02T12:00:00.000Z');
  });

  it('returns NOT_FOUND when the source no longer exists', async () => {
    const result = await unlink.execute({
      sourceId: contextIdFromTrusted('ctx-missing'),
      targetId: contextIdFromTrusted('ctx-b'),
      kind: 'relates-to',
    });
    expect(!result.ok && result.error.code).toBe('NOT_FOUND');
  });
});
