import { beforeEach, describe, expect, it } from 'vitest';
import { RetrieveContext } from './retrieve-context';
import { CaptureContext } from './capture-context';
import { type MetricEvent } from '../dto/metrics';
import { type MetricsSink } from '../ports/metrics-sink';
import { computeNorthStar, type NorthStarSnapshot } from '../dto/metrics';
import { InMemoryContextRepository } from '@infrastructure/persistence/in-memory-context-repository';
import { LexicalRetrievalService } from '@infrastructure/retrieval/lexical-retrieval-service';
import { FixedClock } from '@test-support/fixed-clock';
import { SequentialIdGenerator } from '@test-support/sequential-id-generator';

/** A MetricsSink that exposes recorded events, so tests can assert their content-free shape. */
class RecordingMetricsSink implements MetricsSink {
  readonly events: MetricEvent[] = [];
  async record(event: MetricEvent): Promise<void> {
    this.events.push(event);
  }
  async snapshot(): Promise<NorthStarSnapshot> {
    return computeNorthStar(this.events);
  }
}

describe('RetrieveContext', () => {
  let repository: InMemoryContextRepository;
  let metrics: RecordingMetricsSink;
  let retrieve: RetrieveContext;

  beforeEach(async () => {
    repository = new InMemoryContextRepository();
    metrics = new RecordingMetricsSink();
    const clock = new FixedClock();
    const ids = new SequentialIdGenerator();

    const capture = new CaptureContext({ repository, metrics, clock, idGenerator: ids });
    await capture.execute({ title: 'Database indexing strategy', body: 'b-tree notes' });
    await capture.execute({ title: 'Coffee order', body: 'oat milk latte' });

    retrieve = new RetrieveContext({
      retrieval: new LexicalRetrievalService(repository),
      metrics,
      clock,
      idGenerator: ids,
    });
  });

  it('ranks the relevant object first and returns a session id', async () => {
    const session = await retrieve.execute({ text: 'database' });
    expect(session.sessionId).not.toBe('');
    expect(session.matches[0]?.object.title).toBe('Database indexing strategy');
  });

  it('records a retrieval attempt that contains no query text (content-free)', async () => {
    await retrieve.execute({ text: 'database' });
    const attempt = metrics.events.find((event) => event.kind === 'retrieval-attempted');
    expect(attempt).toBeDefined();
    expect(JSON.stringify(attempt)).not.toContain('database');
  });

  it('returns nothing and records nothing for a blank query', async () => {
    const before = metrics.events.length;
    const session = await retrieve.execute({ text: '   ' });
    expect(session.matches).toEqual([]);
    expect(metrics.events.length).toBe(before);
  });
});
