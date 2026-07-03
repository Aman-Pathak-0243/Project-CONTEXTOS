import { type ContextId, type ContextObject, type RelationshipKind } from '@domain';
import { type ContextRepository } from '../ports/context-repository';

/** Which object's outgoing edges to resolve, optionally narrowed to one kind. */
export type ListRelatedContextsQuery = {
  readonly id: ContextId;
  readonly kind?: RelationshipKind;
};

/**
 * Resolve the objects an object links to (outgoing edges, depth 1), optionally filtered by kind.
 * Dangling edges — targets deleted after linking — are skipped by the repository, never surfaced.
 * Incoming links ("what links here") are deliberately out of scope until an edge query exists
 * (TD-0015). Navigation from a related-objects panel is not a metric event: a meaningful
 * retrieval requires an intentional query acted upon (PDR-0005).
 */
export class ListRelatedContexts {
  constructor(private readonly deps: { readonly repository: ContextRepository }) {}

  async execute(query: ListRelatedContextsQuery): Promise<ReadonlyArray<ContextObject>> {
    return this.deps.repository.listRelated(query.id, query.kind);
  }
}
