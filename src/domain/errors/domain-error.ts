/**
 * Typed domain errors. Every error carries a stable machine-readable `code` and a
 * human-readable `message` (CODING_STANDARDS.md §error-handling). Never throw bare strings.
 */
export abstract class DomainError extends Error {
  /** Stable, machine-readable error code (does not change across message tweaks). */
  abstract readonly code: string;

  protected constructor(message: string) {
    super(message);
    // Preserve the concrete class name for logs (Error sets it to "Error" otherwise).
    this.name = new.target.name;
  }
}

/**
 * A value failed validation while a value object or aggregate was being constructed.
 * Returned as the error branch of a Result — it is an expected, normal-flow outcome,
 * not an exception (CODING_STANDARDS.md §error-handling).
 */
export class ValidationError extends DomainError {
  readonly code = 'VALIDATION_ERROR';
  /** The field that failed validation, when a single field is at fault. */
  readonly field: string | undefined;

  constructor(message: string, field?: string) {
    super(message);
    this.field = field;
  }
}

/**
 * An operation referenced a Context Object that does not exist (e.g. editing or linking a
 * deleted object). Returned as the error branch of a Result — an expected outcome in a
 * store the user can mutate, not an exception.
 */
export class NotFoundError extends DomainError {
  readonly code = 'NOT_FOUND';
  /** The id that could not be resolved. */
  readonly id: string;

  constructor(message: string, id: string) {
    super(message);
    this.id = id;
  }
}
