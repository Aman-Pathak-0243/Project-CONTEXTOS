import { type MetricEvent } from '@application';
import { type ContextRecord } from '../context-object-record';
import { type SqliteSearchHit, type SqliteTagCountRow } from './sqlite-protocol';

/**
 * The typed, transport-agnostic surface the SQLite adapters (repository + metrics sink) call.
 * In the app it is implemented by SqliteWorkerClient over postMessage; in Vitest it is implemented
 * directly over an in-memory sqlite-wasm database, which lets the shared ContextRepository contract
 * suite run against the real engine without a browser (ADR-0011 §8).
 */
export interface SqliteClientPort {
  save(record: ContextRecord): Promise<null>;
  findById(contextId: string): Promise<ContextRecord | null>;
  delete(contextId: string): Promise<null>;
  listAll(): Promise<ContextRecord[]>;
  search(match: string, limit: number): Promise<SqliteSearchHit[]>;
  listRelated(contextId: string, kind: string | null): Promise<ContextRecord[]>;
  listBacklinks(contextId: string, kind: string | null): Promise<ContextRecord[]>;
  listTags(): Promise<SqliteTagCountRow[]>;
  listByTag(tag: string): Promise<ContextRecord[]>;
  recordEvent(event: MetricEvent): Promise<null>;
  listEvents(): Promise<MetricEvent[]>;
  needsMigration(): Promise<boolean>;
  migrate(records: ReadonlyArray<ContextRecord>, events: ReadonlyArray<MetricEvent>): Promise<null>;
}
