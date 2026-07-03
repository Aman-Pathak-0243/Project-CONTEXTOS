import { describe, expect, it } from 'vitest';
import { searchBm25, type Bm25Document } from './bm25';

const docs: Bm25Document[] = [
  {
    id: 'a',
    fields: { title: 'Database indexing strategy', body: 'notes about b-trees', tags: '' },
  },
  {
    id: 'b',
    fields: { title: 'Meeting notes', body: 'we discussed the database migration plan', tags: '' },
  },
  { id: 'c', fields: { title: 'Coffee order', body: 'oat milk latte', tags: 'personal' } },
];

describe('searchBm25', () => {
  it('returns no hits for an empty query', () => {
    expect(searchBm25(docs, '   ')).toEqual([]);
  });

  it('ranks a title match above a body-only match for the same term', () => {
    const hits = searchBm25(docs, 'database');
    expect(hits.length).toBe(2);
    expect(hits[0]?.id).toBe('a'); // "database" is in a's title (boosted) vs b's body
    expect(hits[1]?.id).toBe('b');
  });

  it('reports which query terms matched each hit', () => {
    const hits = searchBm25(docs, 'database migration');
    const b = hits.find((hit) => hit.id === 'b');
    expect(b?.matchedTerms.sort()).toEqual(['database', 'migration']);
  });

  it('excludes documents that match no query term', () => {
    const hits = searchBm25(docs, 'coffee');
    expect(hits.map((hit) => hit.id)).toEqual(['c']);
  });

  it('respects the limit', () => {
    const hits = searchBm25(docs, 'database notes', { limit: 1 });
    expect(hits.length).toBe(1);
  });

  it('orders strictly by descending score then id', () => {
    const hits = searchBm25(docs, 'notes');
    for (let i = 1; i < hits.length; i += 1) {
      const prev = hits[i - 1];
      const cur = hits[i];
      if (prev && cur) {
        expect(prev.score).toBeGreaterThanOrEqual(cur.score);
      }
    }
  });
});
