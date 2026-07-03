import {
  computeNorthStar,
  type MetricEvent,
  type MetricsSink,
  type NorthStarSnapshot,
} from '@application';
import { type SqliteClientPort } from './sqlite-client-port';

/**
 * Measurement adapter for the SQLite-primary store (PDR-0005, ADR-0011): appends content-free
 * MetricEvents to the same on-device SQLite database as the Context Objects (one durable engine,
 * one transactional store) and computes the North Star locally. Nothing is sent off-device.
 */
export class SqliteMetricsSink implements MetricsSink {
  constructor(private readonly client: SqliteClientPort) {}

  async record(event: MetricEvent): Promise<void> {
    await this.client.recordEvent(event);
  }

  async snapshot(): Promise<NorthStarSnapshot> {
    return computeNorthStar(await this.client.listEvents());
  }
}
