import { type ContextObject } from '@domain';

/** One ranked Context Object in a retrieval result, with its score and matched terms. */
export type RetrievalMatch = {
  /** The retrieved Context Object, carrying its provenance and relationships. */
  readonly object: ContextObject;
  /** Relevance score (higher is more relevant). Lexical BM25 in Phase 1 (ADR-0005). */
  readonly score: number;
  /** The query terms that matched this object — used to highlight matches in the UI. */
  readonly matchedTerms: ReadonlyArray<string>;
};

/**
 * The result of a retrieval, returned by the RetrievalService and ContextRepository.search().
 * Provenance/source links travel on every match so an answer is always traceable (ADR-0005).
 */
export type RetrievalResult = {
  readonly matches: ReadonlyArray<RetrievalMatch>;
  /** Measured retrieval latency in milliseconds, when the adapter records it (PERFORMANCE.md). */
  readonly tookMs?: number;
};

/**
 * A retrieval as experienced by the user: the ranked matches plus a session id that lets the
 * UI report which result the user acts on (feeding the North Star instrumentation, PDR-0005).
 */
export type RetrievalSession = {
  readonly sessionId: string;
  readonly matches: ReadonlyArray<RetrievalMatch>;
  readonly tookMs?: number;
};
