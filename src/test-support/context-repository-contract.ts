import { beforeEach, describe, expect, it } from 'vitest';
import { createTag, type Tag } from '@domain';
import { type ContextRepository } from '@application';
import { aContextObject } from './context-object-builder';

/** Build a branded Tag for contract assertions; throws loudly on invalid test input. */
function tagOf(raw: string): Tag {
  const result = createTag(raw);
  if (!result.ok) {
    throw new Error(`Test tag is invalid: "${raw}" — ${result.error.message}`);
  }
  return result.value;
}

/**
 * The shared ContextRepository contract (TESTING.md): one suite, run against every adapter. Any
 * adapter that passes this suite is a drop-in behind the port. Registered by:
 * - the in-memory adapter (context-repository.contract.test.ts, jsdom),
 * - the SQLite adapter against the REAL sqlite-wasm engine in Node with an in-memory database
 *   (sqlite-context-repository.contract.test.ts — ADR-0011 §8),
 * - the IndexedDB/Dexie adapter, exercised against the same behaviours in the Playwright E2E
 *   (a real browser store; the WebKit project runs the fallback path every time).
 */
export function contextRepositoryContract(
  name: string,
  makeRepository: () => ContextRepository,
): void {
  describe(`ContextRepository contract: ${name}`, () => {
    let repo: ContextRepository;

    beforeEach(() => {
      repo = makeRepository();
    });

    it('saves and finds a Context Object by id', async () => {
      const object = aContextObject({ id: 'a', title: 'First' });
      await repo.save(object);
      expect(await repo.findById(object.id)).toEqual(object);
    });

    it('returns null for a missing id', async () => {
      const missing = aContextObject({ id: 'nope' });
      expect(await repo.findById(missing.id)).toBeNull();
    });

    it('upserts by id (a second save replaces the first)', async () => {
      await repo.save(aContextObject({ id: 'a', title: 'Old' }));
      await repo.save(aContextObject({ id: 'a', title: 'New' }));
      const found = await repo.findById(aContextObject({ id: 'a' }).id);
      expect(found?.title).toBe('New');
      expect((await repo.listAll()).length).toBe(1);
    });

    it('deletes a Context Object (and deleting a missing id is a no-op)', async () => {
      const object = aContextObject({ id: 'a' });
      await repo.save(object);
      await repo.delete(object.id);
      expect(await repo.findById(object.id)).toBeNull();
      await repo.delete(object.id);
    });

    it('lists all objects most-recently-created first', async () => {
      await repo.save(aContextObject({ id: 'old', createdAt: '2026-07-01T00:00:00.000Z' }));
      await repo.save(aContextObject({ id: 'new', createdAt: '2026-07-03T00:00:00.000Z' }));
      const ids = (await repo.listAll()).map((object) => object.id);
      expect(ids).toEqual(['new', 'old']);
    });

    it('search returns BM25-ranked matches with matched terms', async () => {
      await repo.save(aContextObject({ id: 'a', title: 'Database indexing', body: 'b-trees' }));
      await repo.save(
        aContextObject({ id: 'b', title: 'Coffee', body: 'about the database migration' }),
      );
      const result = await repo.search({ text: 'database' });
      expect(result.matches[0]?.object.id).toBe('a');
      expect(result.matches[0]?.matchedTerms).toContain('database');
    });

    it('an empty or whitespace-only query yields no matches', async () => {
      await repo.save(aContextObject({ id: 'a', title: 'Database indexing' }));
      expect((await repo.search({ text: '' })).matches).toEqual([]);
      expect((await repo.search({ text: '   ' })).matches).toEqual([]);
    });

    it('clamps the limit: non-positive yields no matches, fractional truncates', async () => {
      await repo.save(aContextObject({ id: 'a', title: 'database one' }));
      await repo.save(aContextObject({ id: 'b', title: 'database two' }));
      await repo.save(aContextObject({ id: 'c', title: 'database three' }));
      expect((await repo.search({ text: 'database', limit: -1 })).matches).toEqual([]);
      expect((await repo.search({ text: 'database', limit: 0 })).matches).toEqual([]);
      expect((await repo.search({ text: 'database', limit: 2.5 })).matches.length).toBe(2);
    });

    it('re-indexes searchable text on upsert: new terms match, removed terms no longer do', async () => {
      await repo.save(aContextObject({ id: 'a', title: 'Zebra migration', body: 'stripes' }));
      await repo.save(aContextObject({ id: 'a', title: 'Okapi habitat', body: 'forest' }));

      const newTerm = await repo.search({ text: 'okapi' });
      expect(newTerm.matches.map((match) => match.object.id)).toEqual(['a']);
      const removedTerm = await repo.search({ text: 'zebra' });
      expect(removedTerm.matches).toEqual([]);
    });

    it('returns edges appended by a later save from listRelated', async () => {
      await repo.save(aContextObject({ id: 'target-1' }));
      await repo.save(aContextObject({ id: 'source', title: 'Unlinked at first' }));
      expect(await repo.listRelated(aContextObject({ id: 'source' }).id)).toEqual([]);

      await repo.save(
        aContextObject({
          id: 'source',
          title: 'Linked later',
          relationships: [{ kind: 'relates-to', targetId: 'target-1' }],
        }),
      );
      const related = await repo.listRelated(aContextObject({ id: 'source' }).id);
      expect(related.map((object) => object.id)).toEqual(['target-1']);
    });

    it('drops edges removed by a later save from listRelated (no merge semantics)', async () => {
      await repo.save(aContextObject({ id: 'target-1' }));
      await repo.save(aContextObject({ id: 'target-2' }));
      await repo.save(
        aContextObject({
          id: 'source',
          relationships: [
            { kind: 'relates-to', targetId: 'target-1' },
            { kind: 'depends-on', targetId: 'target-2' },
          ],
        }),
      );

      await repo.save(
        aContextObject({
          id: 'source',
          relationships: [{ kind: 'depends-on', targetId: 'target-2' }],
        }),
      );
      const related = await repo.listRelated(aContextObject({ id: 'source' }).id);
      expect(related.map((object) => object.id)).toEqual(['target-2']);
      expect(await repo.listRelated(aContextObject({ id: 'source' }).id, 'relates-to')).toEqual([]);
    });

    it('silently skips dangling edges (target deleted after linking)', async () => {
      await repo.save(aContextObject({ id: 'target-1' }));
      await repo.save(
        aContextObject({
          id: 'source',
          relationships: [{ kind: 'relates-to', targetId: 'target-1' }],
        }),
      );
      await repo.delete(aContextObject({ id: 'target-1' }).id);
      expect(await repo.listRelated(aContextObject({ id: 'source' }).id)).toEqual([]);
    });

    it('follows relationships, optionally filtered by kind', async () => {
      await repo.save(aContextObject({ id: 'target-1' }));
      await repo.save(aContextObject({ id: 'target-2' }));
      await repo.save(
        aContextObject({
          id: 'source',
          relationships: [
            { kind: 'depends-on', targetId: 'target-1' },
            { kind: 'relates-to', targetId: 'target-2' },
          ],
        }),
      );
      const source = aContextObject({ id: 'source' });
      const all = await repo.listRelated(source.id);
      expect(all.map((object) => object.id).sort()).toEqual(['target-1', 'target-2']);
      const dependsOn = await repo.listRelated(source.id, 'depends-on');
      expect(dependsOn.map((object) => object.id)).toEqual(['target-1']);
    });

    it('returns related objects in the declaration order of the source aggregate', async () => {
      // Targets are created in a different order (b, a, c) and with ids whose lexicographic order
      // (a, b, c) also differs from the declaration order (c, a, b) — so neither recency nor id
      // ordering can pass this by accident (ADR-0012 §6: this pins the ord mechanism).
      await repo.save(aContextObject({ id: 'b', createdAt: '2026-07-03T00:00:00.000Z' }));
      await repo.save(aContextObject({ id: 'a', createdAt: '2026-07-02T00:00:00.000Z' }));
      await repo.save(aContextObject({ id: 'c', createdAt: '2026-07-01T00:00:00.000Z' }));
      await repo.save(
        aContextObject({
          id: 'source',
          relationships: [
            { kind: 'relates-to', targetId: 'c' },
            { kind: 'relates-to', targetId: 'a' },
            { kind: 'relates-to', targetId: 'b' },
          ],
        }),
      );
      const related = await repo.listRelated(aContextObject({ id: 'source' }).id);
      expect(related.map((object) => object.id)).toEqual(['c', 'a', 'b']);
    });

    it('a later save reorders listRelated to the new declaration order', async () => {
      await repo.save(aContextObject({ id: 'a' }));
      await repo.save(aContextObject({ id: 'b' }));
      const declare = (targets: ReadonlyArray<string>) =>
        aContextObject({
          id: 'source',
          relationships: targets.map((targetId) => ({ kind: 'relates-to', targetId })),
        });
      await repo.save(declare(['a', 'b']));
      await repo.save(declare(['b', 'a']));
      const related = await repo.listRelated(aContextObject({ id: 'source' }).id);
      expect(related.map((object) => object.id)).toEqual(['b', 'a']);
    });

    it('lists backlinks ("what links here") most-recently-created first', async () => {
      await repo.save(aContextObject({ id: 'x' }));
      await repo.save(
        aContextObject({
          id: 'old-source',
          createdAt: '2026-07-01T00:00:00.000Z',
          relationships: [{ kind: 'relates-to', targetId: 'x' }],
        }),
      );
      await repo.save(
        aContextObject({
          id: 'new-source',
          createdAt: '2026-07-03T00:00:00.000Z',
          relationships: [{ kind: 'depends-on', targetId: 'x' }],
        }),
      );
      await repo.save(aContextObject({ id: 'bystander' }));
      const backlinks = await repo.listBacklinks(aContextObject({ id: 'x' }).id);
      expect(backlinks.map((object) => object.id)).toEqual(['new-source', 'old-source']);
    });

    it('filters backlinks by relationship kind', async () => {
      await repo.save(aContextObject({ id: 'x' }));
      await repo.save(
        aContextObject({
          id: 'a',
          relationships: [{ kind: 'depends-on', targetId: 'x' }],
        }),
      );
      await repo.save(
        aContextObject({
          id: 'b',
          relationships: [{ kind: 'relates-to', targetId: 'x' }],
        }),
      );
      const dependants = await repo.listBacklinks(aContextObject({ id: 'x' }).id, 'depends-on');
      expect(dependants.map((object) => object.id)).toEqual(['a']);
    });

    it('returns a source linking the same target under two kinds once (distinct objects)', async () => {
      await repo.save(aContextObject({ id: 'x' }));
      await repo.save(
        aContextObject({
          id: 'a',
          relationships: [
            { kind: 'depends-on', targetId: 'x' },
            { kind: 'relates-to', targetId: 'x' },
          ],
        }),
      );
      const all = await repo.listBacklinks(aContextObject({ id: 'x' }).id);
      expect(all.map((object) => object.id)).toEqual(['a']);
      const related = await repo.listBacklinks(aContextObject({ id: 'x' }).id, 'relates-to');
      expect(related.map((object) => object.id)).toEqual(['a']);
    });

    it('drops backlinks removed by a later save (no merge semantics)', async () => {
      await repo.save(aContextObject({ id: 'x' }));
      await repo.save(
        aContextObject({
          id: 'a',
          relationships: [{ kind: 'relates-to', targetId: 'x' }],
        }),
      );
      await repo.save(aContextObject({ id: 'a', relationships: [] }));
      expect(await repo.listBacklinks(aContextObject({ id: 'x' }).id)).toEqual([]);
    });

    it('drops backlinks whose source was deleted', async () => {
      await repo.save(aContextObject({ id: 'x' }));
      await repo.save(
        aContextObject({
          id: 'a',
          relationships: [{ kind: 'relates-to', targetId: 'x' }],
        }),
      );
      await repo.delete(aContextObject({ id: 'a' }).id);
      expect(await repo.listBacklinks(aContextObject({ id: 'x' }).id)).toEqual([]);
    });

    it('lists tags with usage counts, most used first then alphabetically', async () => {
      expect(await repo.listTags()).toEqual([]);
      await repo.save(aContextObject({ id: 'o1', tags: ['beta', 'alpha'] }));
      await repo.save(aContextObject({ id: 'o2', tags: ['beta'] }));
      await repo.save(aContextObject({ id: 'o3', tags: ['zulu'] }));
      expect(await repo.listTags()).toEqual([
        { tag: tagOf('beta'), count: 2 },
        { tag: tagOf('alpha'), count: 1 },
        { tag: tagOf('zulu'), count: 1 },
      ]);
    });

    it('lists objects carrying a tag most-recently-created first (exact-match only)', async () => {
      await repo.save(
        aContextObject({ id: 'o-old', createdAt: '2026-07-01T00:00:00.000Z', tags: ['alpha'] }),
      );
      await repo.save(
        aContextObject({ id: 'o-new', createdAt: '2026-07-03T00:00:00.000Z', tags: ['alpha'] }),
      );
      await repo.save(aContextObject({ id: 'o-other', tags: ['alphabet'] }));
      const tagged = await repo.listByTag(tagOf('alpha'));
      expect(tagged.map((object) => object.id)).toEqual(['o-new', 'o-old']);
      expect(await repo.listByTag(tagOf('unknown'))).toEqual([]);
    });

    it('tag edits follow the upsert: removed tags disappear from listTags and listByTag', async () => {
      await repo.save(aContextObject({ id: 'o1', tags: ['alpha'] }));
      await repo.save(aContextObject({ id: 'o1', tags: ['beta'] }));
      expect(await repo.listTags()).toEqual([{ tag: tagOf('beta'), count: 1 }]);
      expect(await repo.listByTag(tagOf('alpha'))).toEqual([]);
      expect((await repo.listByTag(tagOf('beta'))).map((object) => object.id)).toEqual(['o1']);
    });
  });
}
