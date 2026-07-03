import { type ContextId, type ContextObject, type RelationshipKind, type Tag } from '@domain';
import {
  type ContextRepository,
  type RetrievalQuery,
  type RetrievalResult,
  type TagCount,
} from '@application';
import { rankContextObjects } from '../retrieval/lexical/rank-context-objects';
import { type ContextDatabase } from './context-database';
import { fromRecord, toRecord } from './context-object-record';
import { byMostRecentlyCreated, byMostUsedTag } from './sort';

/**
 * Durable ContextRepository backed by IndexedDB (via Dexie) — the accepted fallback store behind
 * the ContextRepository port while the SQLite-Wasm/OPFS+FTS5 target is spiked (ADR-0004). Data
 * survives reload. Persisted rows are re-validated at the boundary on read (SECURITY.md); a corrupt
 * row is skipped in list operations so the app degrades gracefully rather than showing a broken
 * screen (Permanent Runnable Rule). Phase-1 lexical retrieval is the shared BM25 ranker (ADR-0005).
 */
export class IndexedDbContextRepository implements ContextRepository {
  constructor(private readonly db: ContextDatabase) {}

  async save(object: ContextObject): Promise<void> {
    await this.db.contexts.put(toRecord(object));
  }

  async findById(id: ContextId): Promise<ContextObject | null> {
    const record = await this.db.contexts.get(id);
    if (record === undefined) {
      return null;
    }
    const result = fromRecord(record);
    if (!result.ok) {
      throw new Error(`Corrupt Context Object record "${id}": ${result.error.message}`);
    }
    return result.value;
  }

  async delete(id: ContextId): Promise<void> {
    await this.db.contexts.delete(id);
  }

  async listAll(): Promise<ReadonlyArray<ContextObject>> {
    const records = await this.db.contexts.toArray();
    const objects: ContextObject[] = [];
    for (const record of records) {
      const result = fromRecord(record);
      if (result.ok) {
        objects.push(result.value);
      }
      // A record that fails boundary validation is skipped (defensive degrade); it should not
      // occur because writes are always validated aggregates.
    }
    objects.sort(byMostRecentlyCreated);
    return objects;
  }

  async search(query: RetrievalQuery): Promise<RetrievalResult> {
    const start = performance.now();
    const objects = await this.listAll();
    const result = rankContextObjects(objects, query);
    return { ...result, tookMs: performance.now() - start };
  }

  async listRelated(id: ContextId, kind?: RelationshipKind): Promise<ReadonlyArray<ContextObject>> {
    const source = await this.tryFind(id);
    if (source === null) {
      return [];
    }
    const related: ContextObject[] = [];
    for (const rel of source.relationships) {
      if (kind !== undefined && rel.kind !== kind) {
        continue;
      }
      const target = await this.tryFind(rel.targetId);
      if (target !== null) {
        related.push(target);
      }
    }
    return related;
  }

  // The fallback store answers the ADR-0012 edge/tag queries by bounded in-process scans over
  // validated objects (recorded posture — TECH_DEBT TD-0010 scope note): no projection tables
  // exist on Dexie, and personal-scale corpora keep the scans cheap. Semantics are pinned by the
  // shared contract (the Vitest run against this adapter is still owed — TD-0012).
  async listBacklinks(
    id: ContextId,
    kind?: RelationshipKind,
  ): Promise<ReadonlyArray<ContextObject>> {
    const objects = await this.listAll(); // Already byMostRecentlyCreated; filter preserves order.
    return objects.filter((candidate) =>
      candidate.relationships.some(
        (rel) => rel.targetId === id && (kind === undefined || rel.kind === kind),
      ),
    );
  }

  async listTags(): Promise<ReadonlyArray<TagCount>> {
    const counts = new Map<Tag, number>();
    for (const object of await this.listAll()) {
      for (const tag of object.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    const tags = [...counts.entries()].map(([tag, count]) => ({ tag, count }));
    return tags.sort(byMostUsedTag);
  }

  async listByTag(tag: Tag): Promise<ReadonlyArray<ContextObject>> {
    const objects = await this.listAll();
    return objects.filter((object) => object.tags.includes(tag));
  }

  // Non-throwing read used by list operations: a corrupt row degrades to null (skipped) rather than
  // throwing, so graph traversal never breaks the screen. findById() stays strict for direct fetches.
  private async tryFind(id: ContextId): Promise<ContextObject | null> {
    const record = await this.db.contexts.get(id);
    if (record === undefined) {
      return null;
    }
    const result = fromRecord(record);
    return result.ok ? result.value : null;
  }
}
