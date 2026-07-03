import { createTimestamp, type Timestamp } from '@domain';
import { type Clock } from '@application';

/** The real wall-clock adapter for the Clock port. The only place the domain's time comes from. */
export class SystemClock implements Clock {
  now(): Timestamp {
    const result = createTimestamp(new Date().toISOString());
    if (!result.ok) {
      // new Date().toISOString() is always a valid ISO-8601 string; a failure here is impossible.
      throw new Error(`SystemClock produced an invalid timestamp: ${result.error.message}`);
    }
    return result.value;
  }
}
