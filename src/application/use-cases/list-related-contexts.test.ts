import { beforeEach, describe, expect, it } from 'vitest';
import { ListRelatedContexts } from './list-related-contexts';
import { contextIdFromTrusted } from '@domain';
import { InMemoryContextRepository } from '@infrastructure/persistence/in-memory-context-repository';
import { aContextObject } from '@test-support/context-object-builder';

describe('ListRelatedContexts', () => {
  let repository: InMemoryContextRepository;
  let listRelated: ListRelatedContexts;

  beforeEach(async () => {
    repository = new InMemoryContextRepository();
    listRelated = new ListRelatedContexts({ repository });
    await repository.save(
      aContextObject({
        id: 'ctx-a',
        title: 'Source',
        relationships: [
          { kind: 'depends-on', targetId: 'ctx-b' },
          { kind: 'relates-to', targetId: 'ctx-gone' },
          { kind: 'relates-to', targetId: 'ctx-c' },
        ],
      }),
    );
    await repository.save(aContextObject({ id: 'ctx-b', title: 'Dependency' }));
    await repository.save(aContextObject({ id: 'ctx-c', title: 'Sibling' }));
  });

  it('resolves outgoing edges to objects, silently skipping dangling targets', async () => {
    const related = await listRelated.execute({ id: contextIdFromTrusted('ctx-a') });
    expect(related.map((object) => object.title)).toEqual(['Dependency', 'Sibling']);
  });

  it('filters by relationship kind when asked', async () => {
    const related = await listRelated.execute({
      id: contextIdFromTrusted('ctx-a'),
      kind: 'depends-on',
    });
    expect(related.map((object) => object.title)).toEqual(['Dependency']);
  });

  it('returns an empty list for a missing source', async () => {
    const related = await listRelated.execute({ id: contextIdFromTrusted('ctx-missing') });
    expect(related).toEqual([]);
  });
});
