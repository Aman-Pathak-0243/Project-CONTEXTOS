import { beforeEach, describe, expect, it } from 'vitest';
import { ListBacklinks } from './list-backlinks';
import { contextIdFromTrusted } from '@domain';
import { InMemoryContextRepository } from '@infrastructure/persistence/in-memory-context-repository';
import { aContextObject } from '@test-support/context-object-builder';

describe('ListBacklinks', () => {
  let repository: InMemoryContextRepository;
  let listBacklinks: ListBacklinks;

  beforeEach(async () => {
    repository = new InMemoryContextRepository();
    listBacklinks = new ListBacklinks({ repository });
    await repository.save(aContextObject({ id: 'ctx-x', title: 'Target' }));
    await repository.save(
      aContextObject({
        id: 'ctx-old',
        title: 'Older source',
        createdAt: '2026-07-01T00:00:00.000Z',
        relationships: [{ kind: 'relates-to', targetId: 'ctx-x' }],
      }),
    );
    await repository.save(
      aContextObject({
        id: 'ctx-new',
        title: 'Newer source',
        createdAt: '2026-07-03T00:00:00.000Z',
        relationships: [{ kind: 'depends-on', targetId: 'ctx-x' }],
      }),
    );
    await repository.save(aContextObject({ id: 'ctx-bystander', title: 'Unlinked' }));
  });

  it('resolves incoming edges ("what links here"), most recently created first', async () => {
    const backlinks = await listBacklinks.execute({ id: contextIdFromTrusted('ctx-x') });
    expect(backlinks.map((object) => object.title)).toEqual(['Newer source', 'Older source']);
  });

  it('filters by relationship kind when asked', async () => {
    const backlinks = await listBacklinks.execute({
      id: contextIdFromTrusted('ctx-x'),
      kind: 'depends-on',
    });
    expect(backlinks.map((object) => object.title)).toEqual(['Newer source']);
  });

  it('returns an empty list when nothing links here', async () => {
    const backlinks = await listBacklinks.execute({ id: contextIdFromTrusted('ctx-bystander') });
    expect(backlinks).toEqual([]);
  });
});
