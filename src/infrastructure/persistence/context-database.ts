import Dexie, { type Table } from 'dexie';
import { type MetricEvent } from '@application';
import { type ContextRecord } from './context-object-record';

/** A metric event as stored, with an auto-incrementing sequence for ordered replay. */
export interface StoredEvent {
  seq?: number;
  event: MetricEvent;
}

/**
 * The on-device IndexedDB database (via Dexie), scoped to this origin so no other web origin can
 * reach the data (SECURITY.md: origin isolation). Holds two tables: the Context Objects and the
 * content-free measurement event log (PDR-0005). This is the accepted fallback store behind the
 * ContextRepository/MetricsSink ports while the SQLite-Wasm/OPFS+FTS5 target is spiked (ADR-0004).
 */
export class ContextDatabase extends Dexie {
  readonly contexts!: Table<ContextRecord, string>;
  readonly events!: Table<StoredEvent, number>;

  constructor(name = 'contextos') {
    super(name);
    this.version(1).stores({
      // Primary key `id`; `createdAt` indexed for recency ordering.
      contexts: 'id, createdAt',
      // Auto-incrementing event log.
      events: '++seq',
    });
  }
}
