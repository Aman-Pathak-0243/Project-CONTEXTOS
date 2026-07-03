import {
  contextIdFromTrusted,
  createContextId,
  createContextObject,
  createProvenance,
  createRelationship,
  createTag,
  createTimestamp,
  type ContextObject,
  type ContextStatus,
  type Relationship,
} from '@domain';

interface ContextObjectOverrides {
  id?: string;
  title?: string;
  body?: string;
  source?: string;
  rationale?: string;
  capturedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  tags?: ReadonlyArray<string>;
  relationships?: ReadonlyArray<{ kind: string; targetId: string }>;
  status?: ContextStatus;
}

/**
 * Build a valid Context Object for tests, stating only the fields a test cares about (TESTING.md
 * prefers builder functions over static JSON blobs). Throws on invalid input — a test-authoring
 * error, surfaced loudly.
 */
export function aContextObject(overrides: ContextObjectOverrides = {}): ContextObject {
  const at = overrides.capturedAt ?? overrides.createdAt ?? '2026-07-02T12:00:00.000Z';
  const timestamp = createTimestamp(at);
  if (!timestamp.ok) {
    throw new Error(timestamp.error.message);
  }
  const createdAt = createTimestamp(overrides.createdAt ?? at);
  if (!createdAt.ok) {
    throw new Error(createdAt.error.message);
  }
  const updatedAt = createTimestamp(overrides.updatedAt ?? overrides.createdAt ?? at);
  if (!updatedAt.ok) {
    throw new Error(updatedAt.error.message);
  }

  const provenance = createProvenance(
    overrides.rationale !== undefined
      ? {
          source: overrides.source ?? 'manual',
          capturedAt: timestamp.value,
          rationale: overrides.rationale,
        }
      : { source: overrides.source ?? 'manual', capturedAt: timestamp.value },
  );
  if (!provenance.ok) {
    throw new Error(provenance.error.message);
  }

  const tags = (overrides.tags ?? []).map((raw) => {
    const tag = createTag(raw);
    if (!tag.ok) {
      throw new Error(tag.error.message);
    }
    return tag.value;
  });

  const relationships: Relationship[] = (overrides.relationships ?? []).map((raw) => {
    const targetId = createContextId(raw.targetId);
    if (!targetId.ok) {
      throw new Error(targetId.error.message);
    }
    const rel = createRelationship(raw.kind, targetId.value);
    if (!rel.ok) {
      throw new Error(rel.error.message);
    }
    return rel.value;
  });

  const created = createContextObject({
    id: contextIdFromTrusted(overrides.id ?? 'ctx-1'),
    title: overrides.title ?? 'Untitled',
    body: overrides.body ?? '',
    provenance: provenance.value,
    createdAt: createdAt.value,
    updatedAt: updatedAt.value,
    tags,
    relationships,
    status: overrides.status ?? 'active',
  });
  if (!created.ok) {
    throw new Error(created.error.message);
  }
  return created.value;
}
