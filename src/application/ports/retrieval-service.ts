import { type RetrievalQuery } from '../dto/retrieval-query';
import { type RetrievalResult } from '../dto/retrieval-result';

/**
 * The provider-independent retrieval port (ADR-0005). Use cases issue a RetrievalQuery and get a
 * RetrievalResult; they never know which technique produced it. Phase 1 is a lexical adapter that
 * delegates to ContextRepository.search() (FTS5/BM25, or the fallback's application-level BM25 ranking).
 * Later phases (on-device embeddings, optional opt-in cloud) are additional adapters behind this
 * same interface — a swap, never a change to the domain or use cases.
 */
export interface RetrievalService {
  /** Return ranked Context Objects (with scores and provenance) for a query. */
  retrieve(query: RetrievalQuery): Promise<RetrievalResult>;
}
