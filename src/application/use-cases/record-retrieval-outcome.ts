import { type ContextId } from '@domain';
import { type Clock } from '../ports/clock';
import { type MetricsSink } from '../ports/metrics-sink';

/** The user acted on a retrieved result (opened it) — a successful, meaningful retrieval. */
export type RecordRetrievalOutcomeCommand = {
  readonly sessionId: string;
  /** The captured object the user acted on. */
  readonly contextId: ContextId;
  /** 0-based rank of the acted-on result within the result list. */
  readonly resultRank: number;
};

/**
 * Record that a retrieval succeeded — the moment a keyword search turns into a *meaningful*
 * retrieval (the North Star). In the single-workspace MVP every stored object is a deliberate
 * capture, so `matchedIntentionalCapture` is always true. Content-free (PDR-0005).
 */
export class RecordRetrievalOutcome {
  constructor(
    private readonly deps: {
      readonly metrics: MetricsSink;
      readonly clock: Clock;
    },
  ) {}

  async execute(command: RecordRetrievalOutcomeCommand): Promise<void> {
    await this.deps.metrics.record({
      kind: 'retrieval-succeeded',
      sessionId: command.sessionId,
      contextId: command.contextId,
      resultRank: command.resultRank,
      matchedIntentionalCapture: true,
      at: this.deps.clock.now(),
    });
  }
}
