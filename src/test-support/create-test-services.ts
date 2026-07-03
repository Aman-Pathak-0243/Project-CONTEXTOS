import {
  CaptureContext,
  FindLinkTargets,
  GetNorthStar,
  LinkContexts,
  ListBacklinks,
  ListContextsByTag,
  ListRecentContexts,
  ListRelatedContexts,
  ListTags,
  RecordRetrievalOutcome,
  RetrieveContext,
  UnlinkContexts,
  UpdateContext,
} from '@application';
import { InMemoryContextRepository } from '@infrastructure/persistence/in-memory-context-repository';
import { InMemoryMetricsSink } from '@infrastructure/persistence/in-memory-metrics-sink';
import { LexicalRetrievalService } from '@infrastructure/retrieval/lexical-retrieval-service';
import { type AppServices } from '@presentation/services-context';
import { FixedClock } from './fixed-clock';
import { SequentialIdGenerator } from './sequential-id-generator';

/**
 * A tiny composition root for tests: wires the in-memory adapters + deterministic clock/id
 * generator into the real use cases and returns AppServices, so component tests exercise the true
 * capture→retrieve flow without a browser store (TESTING.md: tests build their own composition root).
 */
export function createTestServices(): AppServices {
  const repository = new InMemoryContextRepository();
  const metrics = new InMemoryMetricsSink();
  const clock = new FixedClock();
  const idGenerator = new SequentialIdGenerator();
  const retrieval = new LexicalRetrievalService(repository);

  return {
    captureContext: new CaptureContext({ repository, clock, idGenerator, metrics }),
    retrieveContext: new RetrieveContext({ retrieval, clock, idGenerator, metrics }),
    recordRetrievalOutcome: new RecordRetrievalOutcome({ metrics, clock }),
    getNorthStar: new GetNorthStar({ metrics }),
    listRecentContexts: new ListRecentContexts({ repository }),
    updateContext: new UpdateContext({ repository, clock }),
    linkContexts: new LinkContexts({ repository, clock }),
    unlinkContexts: new UnlinkContexts({ repository, clock }),
    listRelatedContexts: new ListRelatedContexts({ repository }),
    findLinkTargets: new FindLinkTargets({ retrieval }),
    listBacklinks: new ListBacklinks({ repository }),
    listTags: new ListTags({ repository }),
    listContextsByTag: new ListContextsByTag({ repository }),
    storeKind: 'in-memory',
  };
}
