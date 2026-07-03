import { type ContextId, type ContextObject, type RelationshipKind } from '@domain';
import { type ContextRepository } from '../ports/context-repository';

/** Which object's incoming edges to resolve, optionally narrowed to one kind. */
export type ListBacklinksQuery = {
  readonly id: ContextId;
  readonly kind?: RelationshipKind;
};

/**
 * "What links here" (ADR-0012): the objects whose relationships point at the given one — distinct
 * sources, most recently created first, resolved by the repository's edge query. The mirror of
 * ListRelatedContexts, and the enabler TD-0019's un-supersede story was waiting for. Viewing or
 * navigating backlinks records NO metric event: PDR-0005 §1 provisionally names
 * "open-a-relationship" as an intentional query, but implementing (or superseding) that clause is
 * a deferred product decision — TD-0020; until then navigation stays uncounted (never inflation).
 */
export class ListBacklinks {
  constructor(private readonly deps: { readonly repository: ContextRepository }) {}

  async execute(query: ListBacklinksQuery): Promise<ReadonlyArray<ContextObject>> {
    return this.deps.repository.listBacklinks(query.id, query.kind);
  }
}
