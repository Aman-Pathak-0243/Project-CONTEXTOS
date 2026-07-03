import { compareTimestamps, type ContextObject } from '@domain';
import { type TagCount } from '@application';

/**
 * Order Context Objects most-recently-created first, breaking ties by id for stable, deterministic
 * ordering. Shared by every ContextRepository adapter so `listAll()` behaves identically across
 * the in-memory, IndexedDB, and (future) SQLite implementations — the contract they all satisfy.
 */
export function byMostRecentlyCreated(a: ContextObject, b: ContextObject): number {
  const byTime = compareTimestamps(b.createdAt, a.createdAt);
  // Deterministic code-unit tie-break (not locale-sensitive) so ordering is identical everywhere.
  return byTime !== 0 ? byTime : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Order tag counts most-used-first with a deterministic code-unit alphabetical tie-break — the
 * `listTags()` ordering every adapter shares (ADR-0012).
 */
export function byMostUsedTag(a: TagCount, b: TagCount): number {
  const byCount = b.count - a.count;
  return byCount !== 0 ? byCount : a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0;
}
