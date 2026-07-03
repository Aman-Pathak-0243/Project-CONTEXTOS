// Public surface of the Domain layer. Pure TypeScript — no frameworks, no I/O (ADR-0001).
// Outer layers import domain types/factories from here (`@domain`).

export { type Result, ok, err, isOk, assertNever } from './shared/result';
export { DomainError, ValidationError, NotFoundError } from './errors/domain-error';

export { type ContextId, createContextId, contextIdFromTrusted } from './values/context-id';
export { type Timestamp, createTimestamp, compareTimestamps } from './values/timestamp';
export { type Tag, createTag } from './values/tag';
export {
  CONTEXT_STATUSES,
  DEFAULT_STATUS,
  type ContextStatus,
  createStatus,
} from './values/status';
export {
  RELATIONSHIP_KINDS,
  type RelationshipKind,
  type Relationship,
  createRelationship,
} from './values/relationship';
export { type Provenance, type ProvenanceInput, createProvenance } from './values/provenance';
export {
  type ContextObject,
  type CreateContextObjectInput,
  type UpdateContextObjectInput,
  MAX_TITLE_LENGTH,
  MAX_BODY_LENGTH,
  createContextObject,
  updateContextObject,
} from './context-object/context-object';
