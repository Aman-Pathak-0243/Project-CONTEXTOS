import { createTimestamp, type Timestamp } from '@domain';
import { type Clock } from '@application';

/** A deterministic Clock test double — time never advances unless told to (ADR-0007; TESTING.md). */
export class FixedClock implements Clock {
  private current: Timestamp;

  constructor(iso = '2026-07-02T12:00:00.000Z') {
    this.current = FixedClock.parse(iso);
  }

  now(): Timestamp {
    return this.current;
  }

  set(iso: string): void {
    this.current = FixedClock.parse(iso);
  }

  advanceMs(ms: number): void {
    this.current = FixedClock.parse(new Date(Date.parse(this.current) + ms).toISOString());
  }

  private static parse(iso: string): Timestamp {
    const result = createTimestamp(iso);
    if (!result.ok) {
      throw new Error(`FixedClock given an invalid timestamp: ${result.error.message}`);
    }
    return result.value;
  }
}
