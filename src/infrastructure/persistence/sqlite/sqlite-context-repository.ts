import {
  createTag,
  type ContextId,
  type ContextObject,
  type RelationshipKind,
  type Tag,
} from '@domain';
import {
  DEFAULT_RETRIEVAL_LIMIT,
  type ContextRepository,
  type RetrievalMatch,
  type RetrievalQuery,
  type RetrievalResult,
  type TagCount,
} from '@application';
import { tokenize } from '../../retrieval/lexical/tokenizer';
import { fromRecord, toRecord, type ContextRecord } from '../context-object-record';
import { byMostRecentlyCreated, byMostUsedTag } from '../sort';
import { buildFtsMatchExpression } from './fts-match';
import { type SqliteClientPort } from './sqlite-client-port';

/**
 * The PRIMARY durable ContextRepository (ADR-0011): SQLite-Wasm on OPFS with FTS5/BM25, running in
 * a dedicated Worker behind the SqliteClientPort. Persisted rows are untrusted input and rehydrate
 * through the shared fromRecord boundary validation (SECURITY.md); corrupt rows are skipped in list
 * operations so the app degrades instead of breaking (Permanent Runnable Rule), while findById
 * stays strict. Search recall + ranking run inside SQLite (FTS5 bm25 with the shared title/tags/body
 * boosts); matchedTerms are computed with the same shared tokenizer the fallback ranker and the UI
 * highlighter use, so both adapters highlight identically.
 */
export class SqliteContextRepository implements ContextRepository {
  constructor(private readonly client: SqliteClientPort) {}

  async save(object: ContextObject): Promise<void> {
    await this.client.save(toRecord(object));
  }

  async findById(id: ContextId): Promise<ContextObject | null> {
    const record = await this.client.findById(id);
    if (record === null) {
      return null;
    }
    const result = fromRecord(record);
    if (!result.ok) {
      throw new Error(`Corrupt Context Object record "${id}": ${result.error.message}`);
    }
    return result.value;
  }

  async delete(id: ContextId): Promise<void> {
    await this.client.delete(id);
  }

  async listAll(): Promise<ReadonlyArray<ContextObject>> {
    const records = await this.client.listAll();
    const objects: ContextObject[] = [];
    for (const record of records) {
      const result = fromRecord(record);
      if (result.ok) {
        objects.push(result.value);
      }
      // A record that fails boundary validation is skipped (defensive degrade).
    }
    // SQL already orders newest-first; re-sorting with the shared comparator guarantees the exact
    // byMostRecentlyCreated contract even for timestamps whose offset format defeats string order.
    objects.sort(byMostRecentlyCreated);
    return objects;
  }

  async search(query: RetrievalQuery): Promise<RetrievalResult> {
    const start = performance.now();
    const expression = buildFtsMatchExpression(query.text);
    if (expression === null) {
      return { matches: [], tookMs: performance.now() - start };
    }
    // Clamp exactly like the shared ranker (slice(0, max(0, limit))): a negative limit must not
    // become SQL's LIMIT -1 (= unbounded) and a fractional one must not throw SQLITE_MISMATCH.
    const limit = Math.max(0, Math.floor(query.limit ?? DEFAULT_RETRIEVAL_LIMIT));
    const hits = await this.client.search(expression.match, limit);

    const matches: RetrievalMatch[] = [];
    for (const hit of hits) {
      const result = fromRecord(hit.record);
      if (!result.ok) {
        continue; // Corrupt row: skipped, same degrade posture as listAll.
      }
      matches.push({
        object: result.value,
        score: hit.score,
        matchedTerms: matchedTermsFor(expression.terms, hit.record),
      });
    }
    return { matches, tookMs: performance.now() - start };
  }

  async listRelated(id: ContextId, kind?: RelationshipKind): Promise<ReadonlyArray<ContextObject>> {
    // One edge-table join (ADR-0012 §6) replaces the S03 N+1 per-edge worker round-trips; the SQL
    // orders by the projection's ord column, preserving the aggregate's declaration order, and the
    // inner join skips dangling edges. Corrupt target rows degrade to a skip below.
    const records = await this.client.listRelated(id, kind ?? null);
    return this.rehydrate(records);
  }

  async listBacklinks(
    id: ContextId,
    kind?: RelationshipKind,
  ): Promise<ReadonlyArray<ContextObject>> {
    const records = await this.client.listBacklinks(id, kind ?? null);
    // SQL already orders newest-first; re-sorting with the shared comparator guarantees the exact
    // byMostRecentlyCreated contract even for timestamps whose offset format defeats string order.
    return this.rehydrate(records).sort(byMostRecentlyCreated);
  }

  async listTags(): Promise<ReadonlyArray<TagCount>> {
    const rows = await this.client.listTags();
    const tagCounts: TagCount[] = [];
    for (const row of rows) {
      // Stored tags are untrusted at rest like every row: re-brand through the domain factory and
      // skip anything that no longer validates (same degrade posture as corrupt rows).
      const tag = createTag(row.tag);
      if (tag.ok && Number.isInteger(row.count) && row.count > 0) {
        tagCounts.push({ tag: tag.value, count: row.count });
      }
    }
    return tagCounts.sort(byMostUsedTag);
  }

  async listByTag(tag: Tag): Promise<ReadonlyArray<ContextObject>> {
    const records = await this.client.listByTag(tag);
    return this.rehydrate(records).sort(byMostRecentlyCreated);
  }

  // Rehydrate a list of untrusted records through the domain boundary, skipping corrupt rows so
  // list surfaces degrade instead of breaking (same posture as listAll).
  private rehydrate(records: ReadonlyArray<ContextRecord>): ContextObject[] {
    const objects: ContextObject[] = [];
    for (const record of records) {
      const result = fromRecord(record);
      if (result.ok) {
        objects.push(result.value);
      }
    }
    return objects;
  }
}

/** Query terms that actually occur in the stored object's text, via the shared tokenizer. */
function matchedTermsFor(terms: ReadonlyArray<string>, record: ContextRecord): string[] {
  const documentTokens = new Set(tokenize(record.searchText));
  return terms.filter((term) => documentTokens.has(term));
}
