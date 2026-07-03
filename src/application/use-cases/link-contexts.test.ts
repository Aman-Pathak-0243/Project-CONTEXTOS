import { beforeEach, describe, expect, it } from 'vitest';
import { LinkContexts } from './link-contexts';
import { contextIdFromTrusted } from '@domain';
import { InMemoryContextRepository } from '@infrastructure/persistence/in-memory-context-repository';
import { aContextObject } from '@test-support/context-object-builder';
import { FixedClock } from '@test-support/fixed-clock';

describe('LinkContexts', () => {
  let repository: InMemoryContextRepository;
  let clock: FixedClock;
  let link: LinkContexts;

  beforeEach(async () => {
    repository = new InMemoryContextRepository();
    clock = new FixedClock('2026-07-03T09:00:00.000Z');
    link = new LinkContexts({ repository, clock });
    await repository.save(
      aContextObject({ id: 'ctx-a', title: 'Source', createdAt: '2026-07-02T12:00:00.000Z' }),
    );
    await repository.save(
      aContextObject({ id: 'ctx-b', title: 'Target', createdAt: '2026-07-02T12:00:00.000Z' }),
    );
  });

  it('persists a directed edge on the source and leaves the target untouched', async () => {
    const result = await link.execute({
      sourceId: contextIdFromTrusted('ctx-a'),
      targetId: contextIdFromTrusted('ctx-b'),
      kind: 'depends-on',
    });

    expect(result.ok).toBe(true);
    const source = await repository.findById(contextIdFromTrusted('ctx-a'));
    expect(source?.relationships).toEqual([{ kind: 'depends-on', targetId: 'ctx-b' }]);
    expect(source?.updatedAt).toBe(clock.now());
    const target = await repository.findById(contextIdFromTrusted('ctx-b'));
    expect(target?.relationships).toEqual([]);
  });

  it('is idempotent: a duplicate link stores one edge and does not bump updatedAt', async () => {
    const command = {
      sourceId: contextIdFromTrusted('ctx-a'),
      targetId: contextIdFromTrusted('ctx-b'),
      kind: 'relates-to',
    };
    await link.execute(command);
    const firstStamp = clock.now();

    clock.advanceMs(60_000);
    const second = await link.execute(command);

    expect(second.ok).toBe(true);
    const source = await repository.findById(contextIdFromTrusted('ctx-a'));
    expect(source?.relationships).toHaveLength(1);
    expect(source?.updatedAt).toBe(firstStamp);
  });

  it('rejects a self-link', async () => {
    const result = await link.execute({
      sourceId: contextIdFromTrusted('ctx-a'),
      targetId: contextIdFromTrusted('ctx-a'),
      kind: 'relates-to',
    });
    expect(!result.ok && result.error.code).toBe('VALIDATION_ERROR');
  });

  it('refuses to create a dangling edge: a missing target is NOT_FOUND and nothing is persisted', async () => {
    const result = await link.execute({
      sourceId: contextIdFromTrusted('ctx-a'),
      targetId: contextIdFromTrusted('ctx-missing'),
      kind: 'relates-to',
    });

    expect(!result.ok && result.error.code).toBe('NOT_FOUND');
    const source = await repository.findById(contextIdFromTrusted('ctx-a'));
    expect(source?.relationships).toEqual([]);
  });

  it('returns NOT_FOUND when the source no longer exists', async () => {
    const result = await link.execute({
      sourceId: contextIdFromTrusted('ctx-missing'),
      targetId: contextIdFromTrusted('ctx-b'),
      kind: 'relates-to',
    });
    expect(!result.ok && result.error.code).toBe('NOT_FOUND');
  });

  it('rejects an unknown relationship kind', async () => {
    const result = await link.execute({
      sourceId: contextIdFromTrusted('ctx-a'),
      targetId: contextIdFromTrusted('ctx-b'),
      kind: 'contradicts',
    });
    expect(!result.ok && result.error.code).toBe('VALIDATION_ERROR');
  });

  it('refuses a supersedes link until its lifecycle semantics ship (TD-0019)', async () => {
    const result = await link.execute({
      sourceId: contextIdFromTrusted('ctx-a'),
      targetId: contextIdFromTrusted('ctx-b'),
      kind: 'supersedes',
    });

    expect(!result.ok && result.error.code).toBe('VALIDATION_ERROR');
    const source = await repository.findById(contextIdFromTrusted('ctx-a'));
    expect(source?.relationships).toEqual([]);
    const target = await repository.findById(contextIdFromTrusted('ctx-b'));
    expect(target?.status).toBe('active');
  });
});
