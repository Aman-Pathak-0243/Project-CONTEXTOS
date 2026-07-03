import { type RetrievalService } from '../ports/retrieval-service';
import { type Clock } from '../ports/clock';
import { type IdGenerator } from '../ports/id-generator';
import { type MetricsSink } from '../ports/metrics-sink';
import { DEFAULT_RETRIEVAL_LIMIT, type RetrievalQuery } from '../dto/retrieval-query';
import { type RetrievalSession } from '../dto/retrieval-result';

/**
 * Retrieve Context Objects by keyword — the read path that is the whole point of the product
 * (North Star). Mints a session id so the UI can later report which result the user acted on,
 * runs the provider-independent RetrievalService, and records a content-free "retrieval-attempted"
 * event (query text is NEVER recorded, per PDR-0005). An empty query returns nothing and records
 * nothing — it is not an intentional query.
 */
export class RetrieveContext {
  constructor(
    private readonly deps: {
      readonly retrieval: RetrievalService;
      readonly clock: Clock;
      readonly idGenerator: IdGenerator;
      readonly metrics: MetricsSink;
    },
  ) {}

  async execute(query: RetrievalQuery): Promise<RetrievalSession> {
    const text = query.text.trim();
    const sessionId = this.deps.idGenerator.nextId();

    if (text.length === 0) {
      return { sessionId, matches: [] };
    }

    const result = await this.deps.retrieval.retrieve({
      text,
      limit: query.limit ?? DEFAULT_RETRIEVAL_LIMIT,
    });

    await this.deps.metrics.record({
      kind: 'retrieval-attempted',
      sessionId,
      resultCount: result.matches.length,
      at: this.deps.clock.now(),
    });

    return result.tookMs !== undefined
      ? { sessionId, matches: result.matches, tookMs: result.tookMs }
      : { sessionId, matches: result.matches };
  }
}
