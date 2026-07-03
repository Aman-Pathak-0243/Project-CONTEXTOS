import { type ContextRepository } from '../ports/context-repository';
import { type TagCount } from '../dto/tag-count';

/**
 * The tag catalogue for browse (ADR-0012): every distinct tag with its usage count, most used
 * first then A→Z. A repository listing, not ranked retrieval — it bypasses RetrievalService and
 * records no metric event (browsing the catalogue is orientation, not a retrieval attempt;
 * whether *opening* a tagged result should count is the TD-0020 product question).
 */
export class ListTags {
  constructor(private readonly deps: { readonly repository: ContextRepository }) {}

  async execute(): Promise<ReadonlyArray<TagCount>> {
    return this.deps.repository.listTags();
  }
}
