import { describe, expect, it } from 'vitest';
import { createTestServices } from '@test-support/create-test-services';

/**
 * The whole point of Session 1, as one test: capture a Context Object, retrieve it by keyword, act
 * on the result, and watch the North Star move from zero to one. This is the metric definition of
 * a "meaningful retrieval" (PDR-0002/PDR-0005) exercised end-to-end through the use cases.
 */
describe('capture → retrieve → act (North Star)', () => {
  it('turns a search that is acted upon into one meaningful retrieval', async () => {
    const services = createTestServices();

    const captured = await services.captureContext.execute({
      title: 'Database indexing strategy',
      body: 'Prefer covering indexes for read-heavy tables.',
      tags: ['db', 'perf'],
    });
    expect(captured.ok).toBe(true);

    const session = await services.retrieveContext.execute({ text: 'database indexing' });
    const first = session.matches[0];
    expect(first?.object.title).toBe('Database indexing strategy');

    if (first) {
      await services.recordRetrievalOutcome.execute({
        sessionId: session.sessionId,
        contextId: first.object.id,
        resultRank: 0,
      });
    }

    const snapshot = await services.getNorthStar.execute();
    expect(snapshot.capturedCount).toBe(1);
    expect(snapshot.meaningfulRetrievals).toBe(1);
    expect(snapshot.retrievalSuccessRate).toBe(1);
    expect(snapshot.captureReuseRate).toBe(1);
  });

  it('does not count a search that is never acted upon', async () => {
    const services = createTestServices();
    await services.captureContext.execute({ title: 'Coffee order', body: 'oat milk latte' });
    await services.retrieveContext.execute({ text: 'coffee' });

    const snapshot = await services.getNorthStar.execute();
    expect(snapshot.meaningfulRetrievals).toBe(0);
    expect(snapshot.retrievalAttempts).toBe(1);
  });
});
