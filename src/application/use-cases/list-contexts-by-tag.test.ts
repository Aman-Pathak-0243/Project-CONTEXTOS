import { beforeEach, describe, expect, it } from 'vitest';
import { ListContextsByTag } from './list-contexts-by-tag';
import { createTag, type Tag } from '@domain';
import { InMemoryContextRepository } from '@infrastructure/persistence/in-memory-context-repository';
import { aContextObject } from '@test-support/context-object-builder';

function tagOf(raw: string): Tag {
  const result = createTag(raw);
  if (!result.ok) {
    throw new Error(`Test tag is invalid: "${raw}"`);
  }
  return result.value;
}

describe('ListContextsByTag', () => {
  let repository: InMemoryContextRepository;
  let listByTag: ListContextsByTag;

  beforeEach(async () => {
    repository = new InMemoryContextRepository();
    listByTag = new ListContextsByTag({ repository });
    await repository.save(
      aContextObject({ id: 'o-old', createdAt: '2026-07-01T00:00:00.000Z', tags: ['alpha'] }),
    );
    await repository.save(
      aContextObject({ id: 'o-new', createdAt: '2026-07-03T00:00:00.000Z', tags: ['alpha'] }),
    );
    await repository.save(aContextObject({ id: 'o-other', tags: ['alphabet'] }));
  });

  it('lists objects carrying the tag, most recently created first', async () => {
    const tagged = await listByTag.execute({ tag: tagOf('alpha') });
    expect(tagged.map((object) => object.id)).toEqual(['o-new', 'o-old']);
  });

  it('matches the normalised tag exactly, not by prefix', async () => {
    const tagged = await listByTag.execute({ tag: tagOf('alphabet') });
    expect(tagged.map((object) => object.id)).toEqual(['o-other']);
  });

  it('returns an empty list for an unknown tag', async () => {
    expect(await listByTag.execute({ tag: tagOf('nope') })).toEqual([]);
  });
});
