import { err, ok, type Result } from '../shared/result';
import { ValidationError } from '../errors/domain-error';

/** The lifecycle states a Context Object can occupy. `active` is the state a fresh capture enters. */
export const CONTEXT_STATUSES = ['active', 'archived', 'superseded'] as const;

export type ContextStatus = (typeof CONTEXT_STATUSES)[number];

/** The state a newly captured Context Object enters. */
export const DEFAULT_STATUS: ContextStatus = 'active';

/** Narrow an untrusted string (e.g. a persisted value) to a ContextStatus. */
export function createStatus(raw: string): Result<ContextStatus, ValidationError> {
  if ((CONTEXT_STATUSES as ReadonlyArray<string>).includes(raw)) {
    return ok(raw as ContextStatus);
  }
  return err(new ValidationError(`Unknown context status: "${raw}"`, 'status'));
}
