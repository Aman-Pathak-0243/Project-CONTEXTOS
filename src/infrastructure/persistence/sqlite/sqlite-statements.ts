import { foldText } from '../../retrieval/lexical/tokenizer';
import { type ContextRecord } from '../context-object-record';

/**
 * The SQLite schema and row↔record mapping for the primary store (ADR-0011). The schema mirrors the
 * shared ContextRecord at-rest shape: scalar columns plus `tags`/`relationships` as JSON text
 * (portable to Postgres jsonb — ADR-0010), a contexts_fts FTS5 projection kept in sync
 * transactionally with every write (explicit writes, no triggers — portable semantics), the
 * content-free metrics event log, and a meta table for one-time flags (Dexie migration). Everything
 * here is pure data + pure functions so the mapping is unit-testable without SQLite.
 */
export const CREATE_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS contexts (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    tags TEXT NOT NULL,
    relationships TEXT NOT NULL,
    provenance_source TEXT NOT NULL,
    provenance_captured_at TEXT NOT NULL,
    provenance_rationale TEXT,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    search_text TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS contexts_created_at_idx ON contexts (created_at DESC, id ASC);
  CREATE VIRTUAL TABLE IF NOT EXISTS contexts_fts
    USING fts5(id UNINDEXED, title, body, tags, tokenize='unicode61');
  CREATE TABLE IF NOT EXISTS context_edges (
    source_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    target_id TEXT NOT NULL,
    ord INTEGER NOT NULL,
    PRIMARY KEY (source_id, kind, target_id)
  );
  CREATE INDEX IF NOT EXISTS context_edges_target_idx ON context_edges (target_id, kind);
  CREATE TABLE IF NOT EXISTS context_tags (
    context_id TEXT NOT NULL,
    tag TEXT NOT NULL,
    PRIMARY KEY (context_id, tag)
  );
  CREATE INDEX IF NOT EXISTS context_tags_tag_idx ON context_tags (tag);
  CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    event TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

export const UPSERT_CONTEXT_SQL = `
  INSERT OR REPLACE INTO contexts (
    id, title, body, tags, relationships, provenance_source, provenance_captured_at,
    provenance_rationale, status, created_at, updated_at, search_text
  ) VALUES (
    $id, $title, $body, $tags, $relationships, $provenanceSource, $provenanceCapturedAt,
    $provenanceRationale, $status, $createdAt, $updatedAt, $searchText
  );
`;

export const DELETE_FTS_SQL = 'DELETE FROM contexts_fts WHERE id = $id;';

export const INSERT_FTS_SQL =
  'INSERT INTO contexts_fts (id, title, body, tags) VALUES ($id, $title, $body, $tags);';

export const DELETE_CONTEXT_SQL = 'DELETE FROM contexts WHERE id = $id;';

export const SELECT_CONTEXT_SQL = 'SELECT * FROM contexts WHERE id = $id;';

/** Newest first, ascending-id tie-break — the byMostRecentlyCreated ordering, expressed in SQL. */
export const SELECT_ALL_CONTEXTS_SQL = 'SELECT * FROM contexts ORDER BY created_at DESC, id ASC;';

/**
 * BM25 recall over the FTS projection, joined back to full rows. Column weights follow the shared
 * ranker's field boosts (title 3 · body 1 · tags 2); the UNINDEXED id column still occupies the
 * first weight slot per FTS5 rules. FTS5's bm25() is more-negative-is-better, so the sign is
 * flipped to the port's higher-is-better contract.
 */
export const SEARCH_CONTEXTS_SQL = `
  SELECT c.*, -bm25(contexts_fts, 0.0, 3.0, 1.0, 2.0) AS score
  FROM contexts_fts
  JOIN contexts c ON c.id = contexts_fts.id
  WHERE contexts_fts MATCH $match
  ORDER BY score DESC, c.id ASC
  LIMIT $limit;
`;

/** Projection maintenance (ADR-0012): a save replaces the id's own edge/tag rows in-transaction. */
export const DELETE_EDGES_SQL = 'DELETE FROM context_edges WHERE source_id = $id;';

export const INSERT_EDGE_SQL =
  'INSERT INTO context_edges (source_id, kind, target_id, ord) VALUES ($sourceId, $kind, $targetId, $ord);';

export const DELETE_TAGS_SQL = 'DELETE FROM context_tags WHERE context_id = $id;';

export const INSERT_TAG_SQL =
  'INSERT INTO context_tags (context_id, tag) VALUES ($contextId, $tag);';

export const WIPE_EDGES_SQL = 'DELETE FROM context_edges;';

export const WIPE_TAGS_SQL = 'DELETE FROM context_tags;';

/** Outgoing edges resolved in the source aggregate's declaration order (ADR-0012 §6). */
export const LIST_RELATED_SQL = `
  SELECT c.* FROM context_edges e
  JOIN contexts c ON c.id = e.target_id
  WHERE e.source_id = $id
  ORDER BY e.ord ASC;
`;

export const LIST_RELATED_BY_KIND_SQL = `
  SELECT c.* FROM context_edges e
  JOIN contexts c ON c.id = e.target_id
  WHERE e.source_id = $id AND e.kind = $kind
  ORDER BY e.ord ASC;
`;

/**
 * Backlinks — "what links here" (ADR-0012 §4). The IN sub-select returns DISTINCT sources by
 * construction, so a source linking the same target under two kinds appears once; the kind filter
 * applies inside the sub-select, before that dedupe.
 */
export const LIST_BACKLINKS_SQL = `
  SELECT c.* FROM contexts c
  WHERE c.id IN (SELECT source_id FROM context_edges WHERE target_id = $id)
  ORDER BY c.created_at DESC, c.id ASC;
`;

export const LIST_BACKLINKS_BY_KIND_SQL = `
  SELECT c.* FROM contexts c
  WHERE c.id IN (SELECT source_id FROM context_edges WHERE target_id = $id AND kind = $kind)
  ORDER BY c.created_at DESC, c.id ASC;
`;

/**
 * The tag catalogue: counts come from the projection (joined to contexts for row existence). A row
 * corrupted out-of-band AFTER its projection was written is still counted here — the documented,
 * bounded trade of ADR-0012 §4 for keeping this an indexed aggregate rather than an O(n) re-parse.
 */
export const LIST_TAGS_SQL = `
  SELECT t.tag AS tag, COUNT(*) AS count
  FROM context_tags t
  JOIN contexts c ON c.id = t.context_id
  GROUP BY t.tag
  ORDER BY count DESC, t.tag ASC;
`;

export const LIST_BY_TAG_SQL = `
  SELECT c.* FROM context_tags t
  JOIN contexts c ON c.id = t.context_id
  WHERE t.tag = $tag
  ORDER BY c.created_at DESC, c.id ASC;
`;

export const INSERT_EVENT_SQL = 'INSERT INTO events (event) VALUES ($event);';

export const SELECT_EVENTS_SQL = 'SELECT event FROM events ORDER BY seq ASC;';

export const MIGRATION_FLAG_KEY = 'dexie-migration';

/** One-time JSON→edge-table backfill flag (ADR-0012 §3) — same atomic meta-flag pattern. */
export const EDGE_PROJECTION_FLAG_KEY = 'edge-projection';

export const SELECT_META_SQL = 'SELECT value FROM meta WHERE key = $key;';

export const UPSERT_META_SQL = 'INSERT OR REPLACE INTO meta (key, value) VALUES ($key, $value);';

/** Bind parameters for UPSERT_CONTEXT_SQL, derived from the shared at-rest record shape. */
export function contextRecordToBind(record: ContextRecord): Record<string, string | null> {
  return {
    $id: record.id,
    $title: record.title,
    $body: record.body,
    $tags: JSON.stringify(record.tags),
    $relationships: JSON.stringify(record.relationships),
    $provenanceSource: record.provenanceSource,
    $provenanceCapturedAt: record.provenanceCapturedAt,
    $provenanceRationale: record.provenanceRationale ?? null,
    $status: record.status,
    $createdAt: record.createdAt,
    $updatedAt: record.updatedAt,
    $searchText: record.searchText,
  };
}

/**
 * Bind parameters for INSERT_FTS_SQL. Tags are indexed as space-joined text. Every field is folded
 * with the shared tokenizer's normalisation (NFKD + strip marks + lower-case) before indexing so
 * FTS5 recall matches the fallback ranker's — query terms are folded the same way (fts-match.ts).
 */
export function contextRecordToFtsBind(record: ContextRecord): Record<string, string> {
  return {
    $id: record.id,
    $title: foldText(record.title),
    $body: foldText(record.body),
    $tags: foldText(record.tags.join(' ')),
  };
}

/**
 * Bind parameters for INSERT_EDGE_SQL, deduped in code by the aggregate's own composite key
 * (`kind:targetId`) with `ord` preserving first-occurrence declaration order. Dedupe here is
 * load-bearing (ADR-0012 §1): the structural row guards accept duplicates that only the domain
 * factory removes, and a tampered duplicate-bearing row must degrade to a deduped projection —
 * never abort a whole backfill/migration transaction with a PRIMARY KEY violation. In-code dedupe
 * also stays portable (no INSERT OR IGNORE / ON CONFLICT dialect divergence — ADR-0010).
 */
export function contextRecordToEdgeBinds(
  record: ContextRecord,
): Array<Record<string, string | number>> {
  const seen = new Set<string>();
  const binds: Array<Record<string, string | number>> = [];
  for (const rel of record.relationships) {
    const key = `${rel.kind}:${rel.targetId}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    binds.push({
      $sourceId: record.id,
      $kind: rel.kind,
      $targetId: rel.targetId,
      $ord: binds.length,
    });
  }
  return binds;
}

/** Bind parameters for INSERT_TAG_SQL, deduped in code (same rationale as the edge binds). */
export function contextRecordToTagBinds(record: ContextRecord): Array<Record<string, string>> {
  const seen = new Set<string>();
  const binds: Array<Record<string, string>> = [];
  for (const tag of record.tags) {
    if (seen.has(tag)) {
      continue;
    }
    seen.add(tag);
    binds.push({ $contextId: record.id, $tag: tag });
  }
  return binds;
}

/** One LIST_TAGS_SQL row, structurally validated (untrusted at rest). Null = corrupt, skipped. */
export function rowToTagCountRow(row: unknown): { tag: string; count: number } | null {
  if (typeof row !== 'object' || row === null) {
    return null;
  }
  const r = row as Record<string, unknown>;
  if (typeof r['tag'] !== 'string' || typeof r['count'] !== 'number') {
    return null;
  }
  return { tag: r['tag'], count: r['count'] };
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isRelationshipArray(value: unknown): value is Array<{ kind: string; targetId: string }> {
  return (
    Array.isArray(value) &&
    value.every(
      (item: unknown) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as { kind?: unknown }).kind === 'string' &&
        typeof (item as { targetId?: unknown }).targetId === 'string',
    )
  );
}

function parseJsonColumn(text: unknown): unknown {
  if (typeof text !== 'string') {
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * Reconstruct the at-rest ContextRecord from an untrusted SQLite row (structural validation only —
 * full domain re-validation happens on the main thread via fromRecord, exactly like the Dexie
 * adapter). Returns null for a structurally corrupt row so list operations can skip it and direct
 * fetches can fail loudly.
 */
export function rowToContextRecord(row: unknown): ContextRecord | null {
  if (typeof row !== 'object' || row === null) {
    return null;
  }
  const r = row as Record<string, unknown>;
  const tags = parseJsonColumn(r['tags']);
  const relationships = parseJsonColumn(r['relationships']);
  if (
    typeof r['id'] !== 'string' ||
    typeof r['title'] !== 'string' ||
    typeof r['body'] !== 'string' ||
    typeof r['provenance_source'] !== 'string' ||
    typeof r['provenance_captured_at'] !== 'string' ||
    typeof r['status'] !== 'string' ||
    typeof r['created_at'] !== 'string' ||
    typeof r['updated_at'] !== 'string' ||
    typeof r['search_text'] !== 'string' ||
    !isStringArray(tags) ||
    !isRelationshipArray(relationships)
  ) {
    return null;
  }
  const base: ContextRecord = {
    id: r['id'],
    title: r['title'],
    body: r['body'],
    tags,
    relationships,
    provenanceSource: r['provenance_source'],
    provenanceCapturedAt: r['provenance_captured_at'],
    status: r['status'],
    createdAt: r['created_at'],
    updatedAt: r['updated_at'],
    searchText: r['search_text'],
  };
  return typeof r['provenance_rationale'] === 'string'
    ? { ...base, provenanceRationale: r['provenance_rationale'] }
    : base;
}
