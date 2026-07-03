/**
 * Deterministic, Unicode-aware tokenizer for lexical retrieval (ADR-0005 Phase 1). Lower-cases,
 * NFKD-normalises, and splits on non-alphanumeric boundaries. Pure and framework-free so the
 * whole retrieval path is unit-testable without a browser.
 */
export function tokenize(text: string): string[] {
  // NFKD-decompose, drop combining marks (accent-fold: "café" → "cafe"), lower-case, then split on
  // non-alphanumeric boundaries. Accent-folding keeps accented words as single, matchable tokens.
  const normalised = text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  return normalised.match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Tokenize and de-duplicate — used for query terms where repetition should not matter. */
export function uniqueTokens(text: string): string[] {
  return Array.from(new Set(tokenize(text)));
}

/**
 * The tokenizer's normalisation step alone (NFKD compatibility fold, strip combining marks,
 * lower-case), preserving word boundaries. Applied to text before it enters the SQLite FTS5
 * projection (ADR-0011 §4) so that FTS5's unicode61 tokenizer sees the same folded forms this
 * tokenizer produces for query terms — without it, ligatures ("ﬁnance") and full-width forms
 * ("ｄａｔａｂａｓｅ") are findable on the fallback ranker but not on the primary store.
 */
export function foldText(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}
