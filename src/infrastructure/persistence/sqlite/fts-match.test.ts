import { describe, expect, it } from 'vitest';
import { buildFtsMatchExpression } from './fts-match';

describe('buildFtsMatchExpression', () => {
  it('quotes each token and ORs them (any-term semantics, like the shared ranker)', () => {
    expect(buildFtsMatchExpression('database migration')).toEqual({
      match: '"database" OR "migration"',
      terms: ['database', 'migration'],
    });
  });

  it('returns null for empty and whitespace-only queries', () => {
    expect(buildFtsMatchExpression('')).toBeNull();
    expect(buildFtsMatchExpression('   \t\n')).toBeNull();
  });

  it('de-duplicates repeated terms', () => {
    expect(buildFtsMatchExpression('notes notes NOTES')?.terms).toEqual(['notes']);
  });

  it('neutralises FTS5 query operators — user text can never inject syntax', () => {
    // Quotes, stars, NEAR, parens, minus and column filters are all reduced to plain tokens.
    const built = buildFtsMatchExpression('"evil" OR title:x NEAR(a b) -c *');
    expect(built).toEqual({
      match: '"evil" OR "or" OR "title" OR "x" OR "near" OR "a" OR "b" OR "c"',
      terms: ['evil', 'or', 'title', 'x', 'near', 'a', 'b', 'c'],
    });
  });

  it('folds accents and case exactly like the shared tokenizer', () => {
    expect(buildFtsMatchExpression('Café')).toEqual({ match: '"cafe"', terms: ['cafe'] });
  });
});
