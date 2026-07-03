import { type ContextId, type Timestamp } from '@domain';

/**
 * Content-free measurement events (PDR-0005). Events record only THAT something happened and
 * structural facts (ids, ranks, counts) — NEVER the query text or captured content. This
 * invariant is load-bearing for the privacy-first posture: query strings and Context Object
 * contents must never enter the measurement stream.
 */
export type MetricEvent =
  | {
      readonly kind: 'context-captured';
      readonly contextId: ContextId;
      readonly at: Timestamp;
    }
  | {
      readonly kind: 'retrieval-attempted';
      readonly sessionId: string;
      readonly resultCount: number;
      readonly at: Timestamp;
    }
  | {
      readonly kind: 'retrieval-succeeded';
      readonly sessionId: string;
      /** Which captured object the user acted on — a structural id, not content. */
      readonly contextId: ContextId;
      /** 0-based rank of the acted-on result within the result list. */
      readonly resultRank: number;
      /** Whether the matched object was a deliberately-captured one (always true in the MVP). */
      readonly matchedIntentionalCapture: boolean;
      readonly at: Timestamp;
    };

/**
 * The North Star and its leading indicators, all computed locally on-device (PDR-0002/PDR-0005).
 * Nothing here leaves the device.
 */
export type NorthStarSnapshot = {
  /** THE North Star: number of meaningful context retrievals (successful, intentional). */
  readonly meaningfulRetrievals: number;
  /** Number of deliberately-captured Context Objects. */
  readonly capturedCount: number;
  /** Distinct retrieval sessions (queries) issued. */
  readonly retrievalAttempts: number;
  /** Distinct retrieval sessions that ended in a success (a result acted upon). */
  readonly retrievalSuccesses: number;
  /** Leading indicator: successful sessions ÷ attempted sessions (0..1). */
  readonly retrievalSuccessRate: number;
  /** Distinct captured objects that were later retrieved and acted upon. */
  readonly reusedCapturedCount: number;
  /** Leading indicator: reused captures ÷ total captures (0..1). Window is provisional (all-time). */
  readonly captureReuseRate: number;
};

const EMPTY_SNAPSHOT: NorthStarSnapshot = {
  meaningfulRetrievals: 0,
  capturedCount: 0,
  retrievalAttempts: 0,
  retrievalSuccesses: 0,
  retrievalSuccessRate: 0,
  reusedCapturedCount: 0,
  captureReuseRate: 0,
};

/**
 * Derive the North Star and leading indicators from the local event log. Pure and deterministic
 * so it is unit-testable without a browser or store. All thresholds/windows are provisional
 * (PDR-0005) — the reuse window here is all-time for the MVP.
 */
export function computeNorthStar(events: ReadonlyArray<MetricEvent>): NorthStarSnapshot {
  if (events.length === 0) {
    return EMPTY_SNAPSHOT;
  }

  const capturedIds = new Set<string>();
  const attemptedSessions = new Set<string>();
  const succeededSessions = new Set<string>();
  const reusedCapturedIds = new Set<string>();
  // Dedup meaningful retrievals by (session, object) so re-opening the same result does not inflate
  // the North Star — a meaningful retrieval is a distinct successful outcome, not a click count.
  const countedOutcomes = new Set<string>();
  let meaningfulRetrievals = 0;

  for (const event of events) {
    switch (event.kind) {
      case 'context-captured':
        capturedIds.add(event.contextId);
        break;
      case 'retrieval-attempted':
        attemptedSessions.add(event.sessionId);
        break;
      case 'retrieval-succeeded':
        if (event.matchedIntentionalCapture) {
          succeededSessions.add(event.sessionId);
          const outcomeKey = `${event.sessionId}::${event.contextId}`;
          if (!countedOutcomes.has(outcomeKey)) {
            countedOutcomes.add(outcomeKey);
            meaningfulRetrievals += 1;
            reusedCapturedIds.add(event.contextId);
          }
        }
        break;
    }
  }

  // Only count reuse of objects we actually recorded as captured.
  let reusedCapturedCount = 0;
  for (const id of reusedCapturedIds) {
    if (capturedIds.has(id)) {
      reusedCapturedCount += 1;
    }
  }

  const capturedCount = capturedIds.size;
  const retrievalAttempts = attemptedSessions.size;
  // A success only counts toward the rate if its session was also an attempt, keeping the rate in 0..1.
  let retrievalSuccesses = 0;
  for (const sessionId of succeededSessions) {
    if (attemptedSessions.has(sessionId)) {
      retrievalSuccesses += 1;
    }
  }

  return {
    meaningfulRetrievals,
    capturedCount,
    retrievalAttempts,
    retrievalSuccesses,
    retrievalSuccessRate: retrievalAttempts > 0 ? retrievalSuccesses / retrievalAttempts : 0,
    reusedCapturedCount,
    captureReuseRate: capturedCount > 0 ? reusedCapturedCount / capturedCount : 0,
  };
}
