import {
  computeNorthStar,
  type MetricEvent,
  type MetricsSink,
  type NorthStarSnapshot,
} from '@application';
import { type ContextDatabase } from './context-database';

/**
 * The default measurement adapter (PDR-0005): a local, on-device event sink. It appends
 * content-free MetricEvents to IndexedDB and computes the North Star + leading indicators locally.
 * Nothing is sent off-device; there is no analytics backend and no network egress.
 */
export class LocalMetricsSink implements MetricsSink {
  constructor(private readonly db: ContextDatabase) {}

  async record(event: MetricEvent): Promise<void> {
    await this.db.events.add({ event });
  }

  async snapshot(): Promise<NorthStarSnapshot> {
    const stored = await this.db.events.toArray();
    return computeNorthStar(stored.map((row) => row.event));
  }
}
