import { beforeEach, describe, expect, it } from 'vitest';
import { ListTags } from './list-tags';
import { InMemoryContextRepository } from '@infrastructure/persistence/in-memory-context-repository';
import { aContextObject } from '@test-support/context-object-builder';

describe('ListTags', () => {
  let repository: InMemoryContextRepository;
  let listTags: ListTags;

  beforeEach(() => {
    repository = new InMemoryContextRepository();
    listTags = new ListTags({ repository });
  });

  it('returns the tag catalogue most used first, alphabetical on ties', async () => {
    await repository.save(aContextObject({ id: 'o1', tags: ['beta', 'alpha'] }));
    await repository.save(aContextObject({ id: 'o2', tags: ['beta'] }));
    await repository.save(aContextObject({ id: 'o3', tags: ['zulu'] }));
    expect(await listTags.execute()).toEqual([
      { tag: 'beta', count: 2 },
      { tag: 'alpha', count: 1 },
      { tag: 'zulu', count: 1 },
    ]);
  });

  it('returns an empty catalogue for an untagged corpus', async () => {
    await repository.save(aContextObject({ id: 'o1' }));
    expect(await listTags.execute()).toEqual([]);
  });
});
