import { type Tag } from '@domain';

/**
 * One tag's usage across the stored corpus — the tag-browse read model (ADR-0012). Ordered by the
 * repository most-used-first with an alphabetical tie-break, so every adapter presents the same
 * catalogue.
 */
export type TagCount = {
  readonly tag: Tag;
  readonly count: number;
};
