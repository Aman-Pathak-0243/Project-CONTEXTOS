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
  type ContextRepository,
  type MetricsSink,
} from '@application';
import { SystemClock } from '@infrastructure/platform/system-clock';
import { UuidIdGenerator } from '@infrastructure/platform/uuid-id-generator';
import { LexicalRetrievalService } from '@infrastructure/retrieval/lexical-retrieval-service';
import { ContextDatabase } from '@infrastructure/persistence/context-database';
import { IndexedDbContextRepository } from '@infrastructure/persistence/indexeddb-context-repository';
import { InMemoryContextRepository } from '@infrastructure/persistence/in-memory-context-repository';
import { LocalMetricsSink } from '@infrastructure/persistence/local-metrics-sink';
import { InMemoryMetricsSink } from '@infrastructure/persistence/in-memory-metrics-sink';
import {
  canAttemptSqlite,
  startSqliteStore,
} from '@infrastructure/persistence/sqlite/sqlite-store';
import { type AppServices, type StoreKind } from './services-context';

/**
 * THE composition root — the one and only place adapters are constructed and injected into use
 * cases (ADR-0001; CODING_STANDARDS.md). This is the single file permitted to import Infrastructure.
 *
 * Store selection (ADR-0004 · ADR-0011): the durable adapter is chosen here by runtime feature
 * detection, async because only a real attempted boot tells the truth (WebKit ephemeral sessions
 * expose the OPFS API and still refuse it). The chain degrades gracefully and never dead-ends:
 *
 *   1. SQLite-Wasm on OPFS + FTS5 in a dedicated Worker — the PRIMARY store (ADR-0011). The engine
 *      loads lazily inside the worker only after the capability precheck passes; first successful
 *      boot migrates any Session-1 IndexedDB data into SQLite (one-time, atomic, idempotent).
 *   2. IndexedDB/Dexie — the automatic fallback (private-browsing modes, OPFS-less browsers, a
 *      second tab while the SAHPool is held, or any boot failure/timeout).
 *   3. In-memory — so the app still runs even with no browser storage at all.
 */
export async function createAppServices(): Promise<AppServices> {
  const clock = new SystemClock();
  const idGenerator = new UuidIdGenerator();

  const { repository, metrics, storeKind } = await selectStore();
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
    storeKind,
  };
}

type SelectedStore = {
  repository: ContextRepository;
  metrics: MetricsSink;
  storeKind: StoreKind;
};

async function selectStore(): Promise<SelectedStore> {
  if (canAttemptSqlite()) {
    try {
      const sqlite = await startSqliteStore();
      return { repository: sqlite.repository, metrics: sqlite.metrics, storeKind: 'sqlite' };
    } catch {
      // OPFS refused (e.g. private browsing), pool held by another tab, boot timeout — fall back.
    }
  }
  if (isIndexedDbAvailable()) {
    const db = new ContextDatabase();
    return {
      repository: new IndexedDbContextRepository(db),
      metrics: new LocalMetricsSink(db),
      storeKind: 'indexeddb',
    };
  }
  return {
    repository: new InMemoryContextRepository(),
    metrics: new InMemoryMetricsSink(),
    storeKind: 'in-memory',
  };
}

function isIndexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}
