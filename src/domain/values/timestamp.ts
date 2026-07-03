import { err, ok, type Result } from '../shared/result';
import { ValidationError } from '../errors/domain-error';

/**
 * An ISO-8601 UTC instant, branded so a raw string can never be passed where a validated
 * Timestamp is expected. Stored as a string for a clean mapping onto Postgres `timestamptz`
 * later (ADR-0010). The domain never reads the wall clock itself — time is injected via the
 * Clock port (CODING_STANDARDS.md §purity).
 */
export type Timestamp = string & { readonly __brand: 'Timestamp' };

// Strict ISO-8601 with an explicit UTC 'Z' or numeric offset. Requiring the offset makes
// compareTimestamps deterministic across host time zones (a bare "2026-07-02 08:00" would be parsed
// in local time and is rejected).
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u;

/** Parse & validate a strict ISO-8601 (offset-qualified) string into a Timestamp value. */
export function createTimestamp(raw: string): Result<Timestamp, ValidationError> {
  if (!ISO_8601.test(raw) || Number.isNaN(Date.parse(raw))) {
    return err(new ValidationError(`Invalid ISO-8601 timestamp: "${raw}"`, 'timestamp'));
  }
  return ok(raw as Timestamp);
}

/**
 * Compare two timestamps. Returns a negative number when `a` is earlier than `b`, zero when
 * equal, positive when later — pure and deterministic (Date.parse, not the wall clock).
 */
export function compareTimestamps(a: Timestamp, b: Timestamp): number {
  return Date.parse(a) - Date.parse(b);
}
