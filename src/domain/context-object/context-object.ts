import { err, ok, type Result } from '../shared/result';
import { ValidationError } from '../errors/domain-error';
import { type ContextId } from '../values/context-id';
import { type Provenance } from '../values/provenance';
import { type Relationship } from '../values/relationship';
import { type Tag } from '../values/tag';
import { CONTEXT_STATUSES, DEFAULT_STATUS, type ContextStatus } from '../values/status';
import { compareTimestamps, type Timestamp } from '../values/timestamp';

/**
 * The atomic unit of ContextOS — a captured piece of knowledge plus the context that makes it
 * reusable. It is explicitly NOT a plain note: it always carries Provenance (where/when/why) and
 * typed Relationships to other objects (PRODUCT_CONTEXT.md). The aggregate is immutable; a change
 * produces a new value (CODING_STANDARDS.md §immutability).
 *
 * Invariants (guaranteed by {@link createContextObject}):
 *  - `title` is non-empty after trimming.
 *  - `updatedAt` is never earlier than `createdAt`.
 *  - `provenance` is always present.
 */
export type ContextObject = {
  readonly id: ContextId;
  /** Short human handle for the captured knowledge. */
  readonly title: string;
  /** The knowledge itself (the content payload). May be empty. */
  readonly body: string;
  readonly tags: ReadonlyArray<Tag>;
  readonly relationships: ReadonlyArray<Relationship>;
  readonly provenance: Provenance;
  readonly status: ContextStatus;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
};

export const MAX_TITLE_LENGTH = 200;
export const MAX_BODY_LENGTH = 100_000;

/** Everything needed to construct a Context Object. Value objects are already validated. */
export type CreateContextObjectInput = {
  readonly id: ContextId;
  readonly title: string;
  readonly body: string;
  readonly provenance: Provenance;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
  readonly tags?: ReadonlyArray<Tag>;
  readonly relationships?: ReadonlyArray<Relationship>;
  readonly status?: ContextStatus;
};

function dedupeTags(tags: ReadonlyArray<Tag>): ReadonlyArray<Tag> {
  return Array.from(new Set(tags));
}

function dedupeRelationships(rels: ReadonlyArray<Relationship>): ReadonlyArray<Relationship> {
  const seen = new Set<string>();
  const out: Relationship[] = [];
  for (const rel of rels) {
    const key = `${rel.kind}:${rel.targetId}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(rel);
    }
  }
  return out;
}

/**
 * Construct a valid Context Object or return the reason it is invalid. This is the single
 * gate through which every Context Object is born — an invalid one cannot exist
 * (CODING_STANDARDS.md §immutability: invariants enforced in the factory).
 */
export function createContextObject(
  input: CreateContextObjectInput,
): Result<ContextObject, ValidationError> {
  const title = input.title.trim();
  if (title.length === 0) {
    return err(new ValidationError('A Context Object must have a non-empty title', 'title'));
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return err(
      new ValidationError(`Title must be at most ${MAX_TITLE_LENGTH} characters`, 'title'),
    );
  }

  const body = input.body;
  if (body.length > MAX_BODY_LENGTH) {
    return err(new ValidationError(`Body must be at most ${MAX_BODY_LENGTH} characters`, 'body'));
  }

  // Invariant: updatedAt >= createdAt.
  if (compareTimestamps(input.updatedAt, input.createdAt) < 0) {
    return err(new ValidationError('updatedAt must not be earlier than createdAt', 'updatedAt'));
  }

  const status = input.status ?? DEFAULT_STATUS;
  if (!(CONTEXT_STATUSES as ReadonlyArray<string>).includes(status)) {
    return err(new ValidationError(`Unknown context status: "${status}"`, 'status'));
  }

  // Invariant: an object cannot point at itself (ARCHITECTURE §5.1 — the aggregate owns this).
  if ((input.relationships ?? []).some((rel) => rel.targetId === input.id)) {
    return err(
      new ValidationError('A Context Object cannot have a relationship to itself', 'relationships'),
    );
  }

  return ok({
    id: input.id,
    title,
    body,
    tags: dedupeTags(input.tags ?? []),
    relationships: dedupeRelationships(input.relationships ?? []),
    provenance: input.provenance,
    status,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  });
}

/** The mutable facets of a Context Object. Omitted fields keep their current value. */
export type UpdateContextObjectInput = {
  readonly title?: string;
  readonly body?: string;
  readonly tags?: ReadonlyArray<Tag>;
  readonly relationships?: ReadonlyArray<Relationship>;
  readonly status?: ContextStatus;
};

/**
 * Produce the updated successor of an existing Context Object (the aggregate is immutable — a
 * change is a new value). Identity, `createdAt` and `provenance` are preserved by construction:
 * provenance records the original capture and never changes on edit. All invariants are
 * re-enforced by routing through {@link createContextObject}. A wall clock that stepped backwards
 * past the object's creation cannot brick editing: an `updatedAt` earlier than `createdAt` is
 * clamped to `createdAt` (persisted rows always satisfy the invariant; boundary re-validation
 * stays strict).
 */
export function updateContextObject(
  existing: ContextObject,
  changes: UpdateContextObjectInput,
  updatedAt: Timestamp,
): Result<ContextObject, ValidationError> {
  const clampedUpdatedAt =
    compareTimestamps(updatedAt, existing.createdAt) < 0 ? existing.createdAt : updatedAt;
  return createContextObject({
    id: existing.id,
    title: changes.title ?? existing.title,
    body: changes.body ?? existing.body,
    provenance: existing.provenance,
    createdAt: existing.createdAt,
    updatedAt: clampedUpdatedAt,
    tags: changes.tags ?? existing.tags,
    relationships: changes.relationships ?? existing.relationships,
    status: changes.status ?? existing.status,
  });
}
