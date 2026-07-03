import { beforeEach, describe, expect, it } from 'vitest';
import { CaptureContext } from './capture-context';
import { InMemoryContextRepository } from '@infrastructure/persistence/in-memory-context-repository';
import { InMemoryMetricsSink } from '@infrastructure/persistence/in-memory-metrics-sink';
import { FixedClock } from '@test-support/fixed-clock';
import { SequentialIdGenerator } from '@test-support/sequential-id-generator';

describe('CaptureContext', () => {
  let repository: InMemoryContextRepository;
  let metrics: InMemoryMetricsSink;
  let clock: FixedClock;
  let capture: CaptureContext;

  beforeEach(() => {
    repository = new InMemoryContextRepository();
    metrics = new InMemoryMetricsSink();
    clock = new FixedClock('2026-07-02T12:00:00.000Z');
    capture = new CaptureContext({
      repository,
      metrics,
      clock,
      idGenerator: new SequentialIdGenerator('ctx'),
    });
  });

  it('captures a Context Object and persists it through the repository', async () => {
    const result = await capture.execute({ title: 'Auth spike', body: 'OPFS + WASM notes' });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.id).toBe('ctx-1');
      expect(result.value.createdAt).toBe(clock.now());
      expect(result.value.provenance.source).toBe('manual');
      const stored = await repository.findById(result.value.id);
      expect(stored?.title).toBe('Auth spike');
    }
  });

  it('records a capture event so the North Star count reflects the new object', async () => {
    await capture.execute({ title: 'One', body: '' });
    await capture.execute({ title: 'Two', body: '' });
    const snapshot = await metrics.snapshot();
    expect(snapshot.capturedCount).toBe(2);
  });

  it('records provenance rationale when given', async () => {
    const result = await capture.execute({
      title: 'T',
      body: 'B',
      rationale: 'because it matters',
    });
    expect(result.ok && result.value.provenance.rationale).toBe('because it matters');
  });

  it('rejects an empty title and persists nothing', async () => {
    const result = await capture.execute({ title: '   ', body: 'orphan' });
    expect(result.ok).toBe(false);
    expect((await repository.listAll()).length).toBe(0);
  });
});
