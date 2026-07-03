import {
  createContextId,
  createContextObject,
  createProvenance,
  createRelationship,
  createStatus,
  createTag,
  createTimestamp,
  err,
  type ContextObject,
  type ProvenanceInput,
  type Relationship,
  type Result,
  type Tag,
  type ValidationError,
} from '@domain';

/**
 * The flat, serializable shape a Context Object takes at rest. Kept close to a relational row so
 * the SQLite→Postgres migration stays a data/adapter exercise, not a re-modelling (ADR-0004/ADR-0010).
 */
export interface ContextRecord {
  id: string;
  title: string;
  body: string;
  tags: string[];
  relationships: Array<{ kind: string; targetId: string }>;
  provenanceSource: string;
  provenanceCapturedAt: string;
  provenanceRationale?: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  /** Denormalised, lower-cased text projection kept for future FTS-style indexing (ADR-0004). */
  searchText: string;
}

/** Map a domain Context Object to its persisted record. */
export function toRecord(object: ContextObject): ContextRecord {
  const base: ContextRecord = {
    id: object.id,
    title: object.title,
    body: object.body,
    tags: object.tags.map((tag) => tag as string),
    relationships: object.relationships.map((rel) => ({
      kind: rel.kind,
      targetId: rel.targetId,
    })),
    provenanceSource: object.provenance.source,
    provenanceCapturedAt: object.provenance.capturedAt,
    status: object.status,
    createdAt: object.createdAt,
    updatedAt: object.updatedAt,
    searchText: `${object.title} ${object.body} ${object.tags.join(' ')}`.toLowerCase(),
  };
  return object.provenance.rationale !== undefined
    ? { ...base, provenanceRationale: object.provenance.rationale }
    : base;
}

/**
 * Reconstruct a domain Context Object from an untrusted persisted record, re-validating every
 * value at the boundary (SECURITY.md: persisted rows are untrusted input). Returns a
 * ValidationError rather than throwing, so a caller can decide how to handle a corrupt row.
 */
export function fromRecord(record: ContextRecord): Result<ContextObject, ValidationError> {
  const id = createContextId(record.id);
  if (!id.ok) return err(id.error);

  const capturedAt = createTimestamp(record.provenanceCapturedAt);
  if (!capturedAt.ok) return err(capturedAt.error);

  const createdAt = createTimestamp(record.createdAt);
  if (!createdAt.ok) return err(createdAt.error);

  const updatedAt = createTimestamp(record.updatedAt);
  if (!updatedAt.ok) return err(updatedAt.error);

  const provenanceInput: ProvenanceInput =
    record.provenanceRationale !== undefined
      ? {
          source: record.provenanceSource,
          capturedAt: capturedAt.value,
          rationale: record.provenanceRationale,
        }
      : { source: record.provenanceSource, capturedAt: capturedAt.value };
  const provenance = createProvenance(provenanceInput);
  if (!provenance.ok) return err(provenance.error);

  const status = createStatus(record.status);
  if (!status.ok) return err(status.error);

  const tags: Tag[] = [];
  for (const rawTag of record.tags) {
    const tag = createTag(rawTag);
    if (!tag.ok) return err(tag.error);
    tags.push(tag.value);
  }

  const relationships: Relationship[] = [];
  for (const rawRel of record.relationships) {
    const targetId = createContextId(rawRel.targetId);
    if (!targetId.ok) return err(targetId.error);
    const rel = createRelationship(rawRel.kind, targetId.value);
    if (!rel.ok) return err(rel.error);
    relationships.push(rel.value);
  }

  return createContextObject({
    id: id.value,
    title: record.title,
    body: record.body,
    provenance: provenance.value,
    createdAt: createdAt.value,
    updatedAt: updatedAt.value,
    tags,
    relationships,
    status: status.value,
  });
}
