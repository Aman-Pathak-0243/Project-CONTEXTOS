import { type MetricEvent } from '@application';
import { type ContextRecord } from '../context-object-record';

/**
 * The typed request/response protocol between the main-thread SQLite adapters and the dedicated
 * SQLite Worker (ADR-0011). Only serializable at-rest shapes cross this boundary — never domain
 * objects, never SQL fragments beyond the pre-tokenized MATCH expression built by fts-match.ts.
 * Provider-specific errors are flattened to contract-level message strings before crossing back.
 */
export type SqliteRequest =
  | { readonly id: number; readonly op: 'save'; readonly record: ContextRecord }
  | { readonly id: number; readonly op: 'find-by-id'; readonly contextId: string }
  | { readonly id: number; readonly op: 'delete'; readonly contextId: string }
  | { readonly id: number; readonly op: 'list-all' }
  | { readonly id: number; readonly op: 'search'; readonly match: string; readonly limit: number }
  | {
      readonly id: number;
      readonly op: 'list-related';
      readonly contextId: string;
      readonly kind: string | null;
    }
  | {
      readonly id: number;
      readonly op: 'list-backlinks';
      readonly contextId: string;
      readonly kind: string | null;
    }
  | { readonly id: number; readonly op: 'list-tags' }
  | { readonly id: number; readonly op: 'list-by-tag'; readonly tag: string }
  | { readonly id: number; readonly op: 'record-event'; readonly event: MetricEvent }
  | { readonly id: number; readonly op: 'list-events' }
  | { readonly id: number; readonly op: 'needs-migration' }
  | {
      readonly id: number;
      readonly op: 'migrate';
      readonly records: ReadonlyArray<ContextRecord>;
      readonly events: ReadonlyArray<MetricEvent>;
    };

/** One BM25 hit: the full at-rest record plus its (higher-is-better) relevance score. */
export type SqliteSearchHit = { readonly record: ContextRecord; readonly score: number };

/** One tag-catalogue row (ADR-0012): the normalised tag text plus its usage count. */
export type SqliteTagCountRow = { readonly tag: string; readonly count: number };

/** Result payloads by op. `find-by-id` distinguishes missing (null) from corrupt (error). */
export type SqliteResultByOp = {
  readonly save: null;
  readonly 'find-by-id': ContextRecord | null;
  readonly delete: null;
  readonly 'list-all': ContextRecord[];
  readonly search: SqliteSearchHit[];
  readonly 'list-related': ContextRecord[];
  readonly 'list-backlinks': ContextRecord[];
  readonly 'list-tags': SqliteTagCountRow[];
  readonly 'list-by-tag': ContextRecord[];
  readonly 'record-event': null;
  readonly 'list-events': MetricEvent[];
  readonly 'needs-migration': boolean;
  readonly migrate: null;
};

export type SqliteOp = SqliteRequest['op'];

export type SqliteWorkerMessage =
  | { readonly kind: 'ready' }
  | { readonly kind: 'boot-error'; readonly error: string }
  | { readonly kind: 'response'; readonly id: number; readonly ok: true; readonly result: unknown }
  | { readonly kind: 'response'; readonly id: number; readonly ok: false; readonly error: string };

/** Narrow an unknown postMessage payload to the protocol (untrusted-boundary check). */
export function isSqliteWorkerMessage(value: unknown): value is SqliteWorkerMessage {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const kind = (value as { kind?: unknown }).kind;
  if (kind === 'ready') {
    return true;
  }
  if (kind === 'boot-error') {
    return typeof (value as { error?: unknown }).error === 'string';
  }
  if (kind === 'response') {
    const message = value as { id?: unknown; ok?: unknown; error?: unknown };
    if (typeof message.id !== 'number' || typeof message.ok !== 'boolean') {
      return false;
    }
    return message.ok || typeof message.error === 'string';
  }
  return false;
}

const KNOWN_OPS: ReadonlySet<string> = new Set([
  'save',
  'find-by-id',
  'delete',
  'list-all',
  'search',
  'list-related',
  'list-backlinks',
  'list-tags',
  'list-by-tag',
  'record-event',
  'list-events',
  'needs-migration',
  'migrate',
] satisfies SqliteOp[]);

/** Narrow an unknown inbound worker message to a request (untrusted-boundary check). */
export function isSqliteRequest(value: unknown): value is SqliteRequest {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const request = value as { id?: unknown; op?: unknown };
  return (
    typeof request.id === 'number' && typeof request.op === 'string' && KNOWN_OPS.has(request.op)
  );
}
