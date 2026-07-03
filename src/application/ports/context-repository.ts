import { type ContextId, type ContextObject, type RelationshipKind, type Tag } from '@domain';
import { type RetrievalQuery } from '../dto/retrieval-query';
import { type RetrievalResult } from '../dto/retrieval-result';
import { type TagCount } from '../dto/tag-count';

/**
 * The single port through which all local persistence and lexical retrieval flow (ADR-0004).
 * The Domain and use cases never see SQL, OPFS, IndexedDB, a worker, or a vendor SDK — only this
 * contract. That is what makes the storage engine reversible: the SQLite-Wasm/OPFS target and the
 * IndexedDB/Dexie fallback both implement this identical interface, and the composition root
 * chooses which is live. Adapters translate provider-specific errors into this contract's terms.
 */
export interface ContextRepository {
  /** Create or update a Context Object (upsert by id). */
  save(object: ContextObject): Promise<void>;

  /** Fetch a Context Object by id, or null if none exists. */
  findById(id: ContextId): Promise<ContextObject | null>;

  /** Remove a Context Object. Deleting a missing id is a no-op. */
  delete(id: ContextId): Promise<void>;

  /**
   * Full-text / BM25 recall over stored objects — the North Star read path (ADR-0004/ADR-0005
   * Phase 1). Returns ranked matches; an empty or whitespace-only query yields no matches.
   */
  search(query: RetrievalQuery): Promise<RetrievalResult>;

  /**
   * Follow the context graph: objects related to `id` (outgoing edges), optionally filtered by
   * relationship kind, in the source aggregate's declaration order.
   */
  listRelated(id: ContextId, kind?: RelationshipKind): Promise<ReadonlyArray<ContextObject>>;

  /**
   * The reverse edge query — "what links here" (ADR-0012): DISTINCT objects whose relationships
   * point AT `id`, optionally filtered by kind (the filter applies before the dedupe), most
   * recently created first. A source linking the same target under two kinds appears once.
   */
  listBacklinks(id: ContextId, kind?: RelationshipKind): Promise<ReadonlyArray<ContextObject>>;

  /** Every distinct tag in the store with its usage count — most used first, then A→Z (ADR-0012). */
  listTags(): Promise<ReadonlyArray<TagCount>>;

  /** All objects carrying `tag` (exact, already-normalised match), most recently created first. */
  listByTag(tag: Tag): Promise<ReadonlyArray<ContextObject>>;

  /** All stored Context Objects, most-recently-created first. Backs the default/recent view. */
  listAll(): Promise<ReadonlyArray<ContextObject>>;
}
