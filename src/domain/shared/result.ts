/**
 * A discriminated result type for modelling expected, normal-flow outcomes as values
 * (validation failure, not-found, empty retrieval) so the compiler forces callers to handle
 * both branches. `throw` is reserved for invariant violations / programmer error
 * (CODING_STANDARDS.md §error-handling).
 */
export type Result<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

/** Construct a success result. */
export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

/** Construct a failure result. */
export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}

/** True when the result is a success (type-narrowing helper). */
export function isOk<T, E>(
  result: Result<T, E>,
): result is { readonly ok: true; readonly value: T } {
  return result.ok;
}

/**
 * Exhaustiveness guard for discriminated unions. A `default` branch calling `assertNever`
 * turns a missing case into a compile error (paired with noFallthroughCasesInSwitch).
 */
export function assertNever(value: never, message = 'Unexpected value'): never {
  throw new Error(`${message}: ${String(value)}`);
}
