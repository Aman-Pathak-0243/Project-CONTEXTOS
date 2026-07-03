import { type ContextId, type ContextObject, type RelationshipKind } from '@domain';
import {
  DEFAULT_RETRIEVAL_LIMIT,
  type ContextRepository,
  type RetrievalMatch,
  type RetrievalQuery,
  type RetrievalResult,
} from '@application';
import { tokenize } from '../../retrieval/lexical/tokenizer';
import { fromRecord, toRecord, type ContextRecord } from '../context-object-record';
import { byMostRecentlyCreated } from '../sort';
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

  // Non-throwing read used by graph traversal: a corrupt or missing row degrades to null (skipped)
  // rather than throwing, so listRelated never breaks the screen. findById() stays strict. Only
  // corrupt-row errors are swallowed — a transport/infrastructure failure still rejects, matching
  // the Dexie adapter (where infra errors propagate out of listRelated).
  private async tryFind(id: ContextId): Promise<ContextObject | null> {
    let record: ContextRecord | null;
    try {
      record = await this.client.findById(id);
    } catch (error) {
      if (error instanceof Error && error.message.includes('Corrupt Context Object record')) {
        return null; // The worker reports a corrupt row as an error; traversal skips it.
      }
      throw error;
    }
    if (record === null) {
      return null;
    }
    const result = fromRecord(record);
    return result.ok ? result.value : null;
  }
}

/** Query terms that actually occur in the stored object's text, via the shared tokenizer. */
function matchedTermsFor(terms: ReadonlyArray<string>, record: ContextRecord): string[] {
  const documentTokens = new Set(tokenize(record.searchText));
  return terms.filter((term) => documentTokens.has(term));
}
