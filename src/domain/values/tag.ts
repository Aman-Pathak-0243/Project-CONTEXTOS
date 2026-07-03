import { err, ok, type Result } from '../shared/result';
import { ValidationError } from '../errors/domain-error';

/** A normalised, lower-cased label attached to a Context Object. Branded. */
export type Tag = string & { readonly __brand: 'Tag' };

const MAX_TAG_LENGTH = 40;

/** Normalise (trim + lower-case + collapse inner whitespace) and validate a tag. */
export function createTag(raw: string): Result<Tag, ValidationError> {
  const normalised = raw.trim().toLowerCase().replace(/\s+/gu, ' ');
  if (normalised.length === 0) {
    return err(new ValidationError('A tag must not be empty', 'tag'));
  }
  if (normalised.length > MAX_TAG_LENGTH) {
    return err(new ValidationError(`A tag must be at most ${MAX_TAG_LENGTH} characters`, 'tag'));
  }
  return ok(normalised as Tag);
}
