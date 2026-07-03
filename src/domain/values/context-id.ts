import { err, ok, type Result } from '../shared/result';
import { ValidationError } from '../errors/domain-error';

/**
 * The identity of a Context Object. Branded so a workspace id (or any bare string) can never
 * be passed where a ContextId is expected (CODING_STANDARDS.md §type-discipline).
 */
export type ContextId = string & { readonly __brand: 'ContextId' };

/** Validate & brand a raw string as a ContextId (non-empty after trimming). */
export function createContextId(raw: string): Result<ContextId, ValidationError> {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return err(new ValidationError('A Context Object id must not be empty', 'id'));
  }
  return ok(trimmed as ContextId);
}

/**
 * Brand a string that is already known to be a valid id (e.g. freshly produced by the
 * IdGenerator port). Throws on an empty id because that is a programmer error, never a
 * normal-flow outcome — callers handling untrusted input must use {@link createContextId}.
 */
export function contextIdFromTrusted(raw: string): ContextId {
  const result = createContextId(raw);
  if (!result.ok) {
    throw new Error(`contextIdFromTrusted received an invalid id: ${result.error.message}`);
  }
  return result.value;
}
