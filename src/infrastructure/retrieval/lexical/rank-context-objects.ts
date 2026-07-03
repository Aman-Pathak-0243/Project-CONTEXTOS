import { type ContextObject } from '@domain';
import {
  DEFAULT_RETRIEVAL_LIMIT,
  type RetrievalMatch,
  type RetrievalQuery,
  type RetrievalResult,
} from '@application';
import { searchBm25 } from './bm25';

/**
 * Rank a set of Context Objects against a keyword query using BM25 with title/tags/body boosts,
 * and resolve each hit back to its full Context Object (carrying provenance + relationships). This
 * is the shared Phase-1 lexical ranking that every ContextRepository adapter uses for search()
 * (ADR-0004/ADR-0005). Pure — no I/O, no timing — so it is deterministically unit-testable.
 */
export function rankContextObjects(
  objects: ReadonlyArray<ContextObject>,
  query: RetrievalQuery,
): RetrievalResult {
  const limit = query.limit ?? DEFAULT_RETRIEVAL_LIMIT;
  const documents = objects.map((object) => ({
    id: object.id,
    fields: { title: object.title, body: object.body, tags: object.tags.join(' ') },
  }));

  const hits = searchBm25(documents, query.text, { limit });
  const byId = new Map<string, ContextObject>(objects.map((object) => [object.id, object]));

  const matches: RetrievalMatch[] = [];
  for (const hit of hits) {
    const object = byId.get(hit.id);
    if (object !== undefined) {
      matches.push({ object, score: hit.score, matchedTerms: hit.matchedTerms });
    }
  }
  return { matches };
}
