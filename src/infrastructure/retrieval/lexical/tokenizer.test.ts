import { describe, expect, it } from 'vitest';
import { tokenize, uniqueTokens } from './tokenizer';

describe('tokenize', () => {
  it('lower-cases and splits on non-alphanumeric boundaries', () => {
    expect(tokenize('Hello, WORLD! foo_bar')).toEqual(['hello', 'world', 'foo', 'bar']);
  });

  it('accent-folds accented words into single tokens and keeps digits', () => {
    expect(tokenize('café 42 naïve')).toEqual(['cafe', '42', 'naive']);
  });

  it('returns an empty array for whitespace-only input', () => {
    expect(tokenize('   \n  ')).toEqual([]);
  });
});

describe('uniqueTokens', () => {
  it('de-duplicates repeated terms', () => {
    expect(uniqueTokens('auth auth spike auth')).toEqual(['auth', 'spike']);
  });
});
