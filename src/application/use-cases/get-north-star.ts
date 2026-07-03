import { type NorthStarSnapshot } from '../dto/metrics';
import { type MetricsSink } from '../ports/metrics-sink';

/**
 * Read the current North Star + leading indicators, computed locally on-device. Used by the UI to
 * make the value the user is creating visible (honestly small at first — the C4 cold-start).
 */
export class GetNorthStar {
  constructor(private readonly deps: { readonly metrics: MetricsSink }) {}

  async execute(): Promise<NorthStarSnapshot> {
    return this.deps.metrics.snapshot();
  }
}
