import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LINK_TARGET_LIMIT, FindLinkTargets } from './find-link-targets';
import { contextIdFromTrusted } from '@domain';
import { InMemoryContextRepository } from '@infrastructure/persistence/in-memory-context-repository';
import { LexicalRetrievalService } from '@infrastructure/retrieval/lexical-retrieval-service';
import { aContextObject } from '@test-support/context-object-builder';

describe('FindLinkTargets', () => {
  let repository: InMemoryContextRepository;
  let find: FindLinkTargets;

  beforeEach(() => {
    repository = new InMemoryContextRepository();
    find = new FindLinkTargets({ retrieval: new LexicalRetrievalService(repository) });
  });

  it('returns matches for the query text', async () => {
    await repository.save(aContextObject({ id: 'ctx-1', title: 'GraphQL pagination notes' }));
    await repository.save(aContextObject({ id: 'ctx-2', title: 'Unrelated' }));

    const matches = await find.execute({ text: 'graphql' });
    expect(matches.map((match) => match.object.id)).toEqual(['ctx-1']);
  });

  it('excludes the source and already-linked targets without starving the list', async () => {
    for (let i = 1; i <= DEFAULT_LINK_TARGET_LIMIT + 2; i += 1) {
      await repository.save(aContextObject({ id: `ctx-${i}`, title: `Indexing note ${i}` }));
    }

    const matches = await find.execute({
      text: 'indexing',
      excludeIds: [contextIdFromTrusted('ctx-1'), contextIdFromTrusted('ctx-2')],
    });

    const ids = matches.map((match) => match.object.id);
    expect(ids).not.toContain('ctx-1');
    expect(ids).not.toContain('ctx-2');
    expect(ids).toHaveLength(DEFAULT_LINK_TARGET_LIMIT);
  });

  it('returns nothing for an empty or whitespace-only query', async () => {
    await repository.save(aContextObject({ id: 'ctx-1', title: 'Anything' }));
    expect(await find.execute({ text: '' })).toEqual([]);
    expect(await find.execute({ text: '   ' })).toEqual([]);
  });

  it('clamps the limit', async () => {
    await repository.save(aContextObject({ id: 'ctx-1', title: 'Indexing note' }));
    expect(await find.execute({ text: 'indexing', limit: 0 })).toEqual([]);
    expect(await find.execute({ text: 'indexing', limit: -3 })).toEqual([]);
  });
});
