import { type ContextObject } from '@domain';
import { type ContextRepository } from '../ports/context-repository';

const DEFAULT_RECENT_LIMIT = 50;

/**
 * List the most-recently-captured Context Objects. Backs the default view the user sees before
 * they search, so the app is never an intimidating blank slate (UI_DESIGN_SYSTEM.md: cold-start
 * states are first-class).
 */
export class ListRecentContexts {
  constructor(private readonly deps: { readonly repository: ContextRepository }) {}

  async execute(limit: number = DEFAULT_RECENT_LIMIT): Promise<ReadonlyArray<ContextObject>> {
    const all = await this.deps.repository.listAll();
    return all.slice(0, Math.max(0, limit));
  }
}
