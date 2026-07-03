import {
  type ContextRepository,
  type RetrievalQuery,
  type RetrievalResult,
  type RetrievalService,
} from '@application';

/**
 * Phase-1 lexical retrieval adapter (ADR-0005). It delegates to ContextRepository.search(), which
 * runs the BM25 recall path (FTS5 in the SQLite target; in the IndexedDB fallback, the shared BM25
 * ranker over the stored objects, re-ranked per query — a persistent index is a follow-up, TD-0010).
 * Later phases (on-device embeddings, optional opt-in cloud) are additional
 * RetrievalService adapters that fuse with or wrap this one — never a change to the domain.
 */
export class LexicalRetrievalService implements RetrievalService {
  constructor(private readonly repository: ContextRepository) {}

  async retrieve(query: RetrievalQuery): Promise<RetrievalResult> {
    return this.repository.search(query);
  }
}
