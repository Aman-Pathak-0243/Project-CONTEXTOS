import { describe, expect, it } from 'vitest';
import { computeNorthStar, type MetricEvent } from './metrics';
import { contextIdFromTrusted, createTimestamp, type Timestamp } from '@domain';

function at(): Timestamp {
  const t = createTimestamp('2026-07-02T12:00:00.000Z');
  if (!t.ok) throw new Error('bad ts');
  return t.value;
}

describe('computeNorthStar', () => {
  it('returns all-zero for an empty log', () => {
    const snapshot = computeNorthStar([]);
    expect(snapshot.meaningfulRetrievals).toBe(0);
    expect(snapshot.retrievalSuccessRate).toBe(0);
    expect(snapshot.captureReuseRate).toBe(0);
  });

  it('counts a meaningful retrieval only when a query is acted upon', () => {
    const events: MetricEvent[] = [
      { kind: 'context-captured', contextId: contextIdFromTrusted('c1'), at: at() },
      { kind: 'context-captured', contextId: contextIdFromTrusted('c2'), at: at() },
      { kind: 'retrieval-attempted', sessionId: 's1', resultCount: 2, at: at() },
      {
        kind: 'retrieval-succeeded',
        sessionId: 's1',
        contextId: contextIdFromTrusted('c1'),
        resultRank: 0,
        matchedIntentionalCapture: true,
        at: at(),
      },
    ];
    const snapshot = computeNorthStar(events);
    expect(snapshot.capturedCount).toBe(2);
    expect(snapshot.meaningfulRetrievals).toBe(1);
    expect(snapshot.retrievalAttempts).toBe(1);
    expect(snapshot.retrievalSuccesses).toBe(1);
    expect(snapshot.retrievalSuccessRate).toBe(1);
    expect(snapshot.reusedCapturedCount).toBe(1);
    expect(snapshot.captureReuseRate).toBe(0.5);
  });

  it('does not count a success flagged as not-intentional-capture', () => {
    const events: MetricEvent[] = [
      { kind: 'retrieval-attempted', sessionId: 's1', resultCount: 1, at: at() },
      {
        kind: 'retrieval-succeeded',
        sessionId: 's1',
        contextId: contextIdFromTrusted('c1'),
        resultRank: 0,
        matchedIntentionalCapture: false,
        at: at(),
      },
    ];
    expect(computeNorthStar(events).meaningfulRetrievals).toBe(0);
  });

  it('computes success rate as successful sessions over attempted sessions', () => {
    const events: MetricEvent[] = [
      { kind: 'retrieval-attempted', sessionId: 's1', resultCount: 1, at: at() },
      { kind: 'retrieval-attempted', sessionId: 's2', resultCount: 0, at: at() },
      {
        kind: 'retrieval-succeeded',
        sessionId: 's1',
        contextId: contextIdFromTrusted('c1'),
        resultRank: 0,
        matchedIntentionalCapture: true,
        at: at(),
      },
    ];
    expect(computeNorthStar(events).retrievalSuccessRate).toBe(0.5);
  });
});
