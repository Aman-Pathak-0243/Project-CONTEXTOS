import { err, ok, type Result } from '../shared/result';
import { ValidationError } from '../errors/domain-error';
import { type ContextId } from './context-id';

/**
 * The typed edges of the context graph. Retrieval can follow these later ("find the graph,
 * not just the string"); the Session-1 keyword slice persists them but does not yet traverse
 * them (PRODUCT_CONTEXT.md — relationships must exist in the model from day one).
 */
export const RELATIONSHIP_KINDS = ['depends-on', 'supersedes', 'relates-to'] as const;

export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];

/** A directed, typed link from one Context Object to another. */
export type Relationship = {
  readonly kind: RelationshipKind;
  readonly targetId: ContextId;
};

/** Validate a relationship kind and pair it with a (already validated) target id. */
export function createRelationship(
  kind: string,
  targetId: ContextId,
): Result<Relationship, ValidationError> {
  if (!(RELATIONSHIP_KINDS as ReadonlyArray<string>).includes(kind)) {
    return err(new ValidationError(`Unknown relationship kind: "${kind}"`, 'relationship'));
  }
  return ok({ kind: kind as RelationshipKind, targetId });
}
