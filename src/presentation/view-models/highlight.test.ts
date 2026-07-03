import { describe, expect, it } from 'vitest';
import { highlightSegments, snippet } from './highlight';

describe('highlightSegments', () => {
  it('returns a single non-match segment when there are no terms', () => {
    expect(highlightSegments('hello world', [])).toEqual([{ text: 'hello world', match: false }]);
  });

  it('marks whole-token matches only (not substrings)', () => {
    const segments = highlightSegments('a cat in a category', ['cat']);
    const matched = segments.filter((segment) => segment.match).map((segment) => segment.text);
    expect(matched).toEqual(['cat']);
  });

  it('matches case-insensitively', () => {
    const segments = highlightSegments('Database DATABASE', ['database']);
    expect(segments.filter((segment) => segment.match).length).toBe(2);
  });
});

describe('snippet', () => {
  it('returns the full body when it is short', () => {
    expect(snippet('short body', ['body'])).toBe('short body');
  });

  it('centres a truncated snippet on the first matched term', () => {
    const body = `${'x'.repeat(300)} needle ${'y'.repeat(300)}`;
    const result = snippet(body, ['needle']);
    expect(result).toContain('needle');
    expect(result.length).toBeLessThan(body.length);
    expect(result.startsWith('…')).toBe(true);
  });
});
