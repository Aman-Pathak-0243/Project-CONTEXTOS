import { type ContextObject, type Tag } from '@domain';
import { type ContextRepository } from '../ports/context-repository';

/** Which (already-normalised, domain-validated) tag to browse. */
export type ListContextsByTagQuery = {
  readonly tag: Tag;
};

/**
 * All objects carrying one tag, most recently created first (ADR-0012) — the tag-browse listing.
 * Exact match on the normalised tag; an unknown tag simply yields an empty list. Metrics-free,
 * like every browse/navigation surface (PDR-0005 counts intentional queries acted upon; the
 * open-question for browse-opens is recorded as TD-0020).
 */
export class ListContextsByTag {
  constructor(private readonly deps: { readonly repository: ContextRepository }) {}

  async execute(query: ListContextsByTagQuery): Promise<ReadonlyArray<ContextObject>> {
    return this.deps.repository.listByTag(query.tag);
  }
}
