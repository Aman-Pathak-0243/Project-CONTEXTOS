import {
  computeNorthStar,
  type MetricEvent,
  type MetricsSink,
  type NorthStarSnapshot,
} from '@application';

/**
 * Ephemeral MetricsSink used (1) in tests and (2) as the composition-root fallback when IndexedDB
 * is unavailable. Content-free events are held in memory and the North Star computed locally; the
 * count does not survive reload in this mode.
 */
export class InMemoryMetricsSink implements MetricsSink {
  private readonly events: MetricEvent[] = [];

  async record(event: MetricEvent): Promise<void> {
    this.events.push(event);
    return Promise.resolve();
  }

  async snapshot(): Promise<NorthStarSnapshot> {
    return Promise.resolve(computeNorthStar(this.events));
  }
}
