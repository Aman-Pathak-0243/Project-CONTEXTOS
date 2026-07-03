import { type MetricEvent, type NorthStarSnapshot } from '../dto/metrics';

/**
 * The measurement port (PDR-0005). Analytics is provider-independent: the default adapter is a
 * local, on-device event sink that sends nothing off-device. Introducing an optional, opt-in
 * aggregate sink later is an adapter change, never a domain change. Only content-free MetricEvents
 * cross this boundary.
 */
export interface MetricsSink {
  /** Append a content-free measurement event to the local log. */
  record(event: MetricEvent): Promise<void>;

  /** Compute the North Star + leading indicators locally from the event log. */
  snapshot(): Promise<NorthStarSnapshot>;
}
