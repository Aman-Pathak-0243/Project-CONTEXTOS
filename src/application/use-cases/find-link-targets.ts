import { type ContextId } from '@domain';
import { type RetrievalService } from '../ports/retrieval-service';
import { type RetrievalMatch } from '../dto/retrieval-result';

/** A lookup typed into the link picker — not a knowledge retrieval. */
export type FindLinkTargetsQuery = {
  readonly text: string;
  /** Objects that must not be offered (the source itself and already-linked targets). */
  readonly excludeIds?: ReadonlyArray<ContextId>;
  readonly limit?: number;
};

/** A link picker offers a short list, not a results page. */
export const DEFAULT_LINK_TARGET_LIMIT = 8;

/**
 * Search for objects to link to, excluding the source and anything already linked. Ranked lookup
 * goes through the RetrievalService port like every other relevance query (ADR-0005) — but this
 * use case deliberately skips RetrieveContext, so no session is minted and no retrieval metric is
 * recorded: picking a link target is maintenance, not a retrieval attempt, and counting it would
 * distort the North Star denominators (PDR-0005 counts only intentional knowledge retrievals).
 */
export class FindLinkTargets {
  constructor(private readonly deps: { readonly retrieval: RetrievalService }) {}

  async execute(query: FindLinkTargetsQuery): Promise<ReadonlyArray<RetrievalMatch>> {
    const text = query.text.trim();
    if (text.length === 0) {
      return [];
    }

    const limit = Math.max(0, Math.floor(query.limit ?? DEFAULT_LINK_TARGET_LIMIT));
    const excluded = new Set<string>(query.excludeIds ?? []);
    // Over-fetch by the exclusion count so exclusions do not starve the list.
    const result = await this.deps.retrieval.retrieve({ text, limit: limit + excluded.size });
    return result.matches.filter((match) => !excluded.has(match.object.id)).slice(0, limit);
  }
}
