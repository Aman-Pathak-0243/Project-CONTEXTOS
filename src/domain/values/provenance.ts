import { err, ok, type Result } from '../shared/result';
import { ValidationError } from '../errors/domain-error';
import { type Timestamp } from './timestamp';

/**
 * Where a Context Object came from and when — a first-class part of every object, never loose
 * UI metadata (PRODUCT_CONTEXT.md). Provenance is what lets a user (and, later, an agent) trust
 * a piece of context, and it is what makes "intentional capture" legible to the North Star
 * instrumentation (PDR-0005). It is immutable once set.
 */
export type Provenance = {
  /** Where it came from: e.g. "manual", an app/session tag, a URL. */
  readonly source: string;
  /** When it was captured. */
  readonly capturedAt: Timestamp;
  /** Why it was captured (optional free text). */
  readonly rationale?: string;
};

const MAX_SOURCE_LENGTH = 200;
const MAX_RATIONALE_LENGTH = 2000;

/** Input for building Provenance — plain values from the application layer. */
export type ProvenanceInput = {
  readonly source: string;
  readonly capturedAt: Timestamp;
  readonly rationale?: string;
};

/** Validate & construct an immutable Provenance value object. */
export function createProvenance(input: ProvenanceInput): Result<Provenance, ValidationError> {
  const source = input.source.trim();
  if (source.length === 0) {
    return err(new ValidationError('Provenance requires a source', 'provenance.source'));
  }
  if (source.length > MAX_SOURCE_LENGTH) {
    return err(
      new ValidationError(
        `Provenance source must be at most ${MAX_SOURCE_LENGTH} characters`,
        'provenance.source',
      ),
    );
  }

  const rationale = input.rationale?.trim();
  if (rationale !== undefined && rationale.length > MAX_RATIONALE_LENGTH) {
    return err(
      new ValidationError(
        `Provenance rationale must be at most ${MAX_RATIONALE_LENGTH} characters`,
        'provenance.rationale',
      ),
    );
  }

  // Build conditionally so an absent rationale stays absent (exactOptionalPropertyTypes).
  const provenance: Provenance =
    rationale !== undefined && rationale.length > 0
      ? { source, capturedAt: input.capturedAt, rationale }
      : { source, capturedAt: input.capturedAt };

  return ok(provenance);
}
