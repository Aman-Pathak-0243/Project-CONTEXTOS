import { type ContextId, type ContextObject, type RelationshipKind, type Tag } from '@domain';
import {
  type ContextRepository,
  type RetrievalQuery,
  type RetrievalResult,
  type TagCount,
} from '@application';
import { rankContextObjects } from '../retrieval/lexical/rank-context-objects';
import { byMostRecentlyCreated, byMostUsedTag } from './sort';

/**
 * An ephemeral, in-memory ContextRepository. It is a first-class adapter: it satisfies the same
 * contract as the durable adapters and is used (1) as the deterministic subject of the shared
 * ContextRepository contract suite, (2) by use-case unit tests, and (3) as a safe fallback at the
 * composition root when no durable store is available (data does not survive reload). It never
 * touches the DOM or network.
 */
export class InMemoryContextRepository implements ContextRepository {
  private readonly store = new Map<string, ContextObject>();

  async save(object: ContextObject): Promise<void> {
    this.store.set(object.id, object);
    return Promise.resolve();
  }

  async findById(id: ContextId): Promise<ContextObject | null> {
    return Promise.resolve(this.store.get(id as string) ?? null);
  }

  async delete(id: ContextId): Promise<void> {
    this.store.delete(id);
    return Promise.resolve();
  }

  async listAll(): Promise<ReadonlyArray<ContextObject>> {
    return Promise.resolve([...this.store.values()].sort(byMostRecentlyCreated));
  }

  async search(query: RetrievalQuery): Promise<RetrievalResult> {
    const objects = [...this.store.values()];
    const start = performance.now();
    const result = rankContextObjects(objects, query);
    return Promise.resolve({ ...result, tookMs: performance.now() - start });
  }

  async listRelated(id: ContextId, kind?: RelationshipKind): Promise<ReadonlyArray<ContextObject>> {
    const source = this.store.get(id);
    if (source === undefined) {
      return Promise.resolve([]);
    }
    const related: ContextObject[] = [];
    for (const rel of source.relationships) {
      if (kind !== undefined && rel.kind !== kind) {
        continue;
      }
      const target = this.store.get(rel.targetId);
      if (target !== undefined) {
        related.push(target);
      }
    }
    return Promise.resolve(related);
  }

  async listBacklinks(
    id: ContextId,
    kind?: RelationshipKind,
  ): Promise<ReadonlyArray<ContextObject>> {
    // DISTINCT sources by construction: each stored object is visited once, so a source linking
    // the same target under two kinds still appears once (ADR-0012 §4).
    const sources = [...this.store.values()].filter((candidate) =>
      candidate.relationships.some(
        (rel) => rel.targetId === id && (kind === undefined || rel.kind === kind),
      ),
    );
    return Promise.resolve(sources.sort(byMostRecentlyCreated));
  }

  async listTags(): Promise<ReadonlyArray<TagCount>> {
    const counts = new Map<Tag, number>();
    for (const object of this.store.values()) {
      for (const tag of object.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    const tags = [...counts.entries()].map(([tag, count]) => ({ tag, count }));
    return Promise.resolve(tags.sort(byMostUsedTag));
  }

  async listByTag(tag: Tag): Promise<ReadonlyArray<ContextObject>> {
    const tagged = [...this.store.values()].filter((object) => object.tags.includes(tag));
    return Promise.resolve(tagged.sort(byMostRecentlyCreated));
  }
}
