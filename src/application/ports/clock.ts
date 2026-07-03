import { type Timestamp } from '@domain';

/**
 * Time source. The domain and use cases never read the wall clock directly; they receive the
 * current instant through this port so logic stays pure and deterministically testable
 * (ADR-0001; CODING_STANDARDS.md §purity). The test double is `FixedClock`.
 */
export interface Clock {
  /** The current instant as a validated Timestamp. */
  now(): Timestamp;
}
