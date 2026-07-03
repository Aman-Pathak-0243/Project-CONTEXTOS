import { uniqueTokens } from '../../retrieval/lexical/tokenizer';

/**
 * Build a safe FTS5 MATCH expression from raw user query text (ADR-0011). The text is reduced to
 * plain alphanumeric tokens by the shared tokenizer — the same one the fallback ranker and the UI
 * highlighter use — so FTS5 query operators (quotes, NEAR, -, *, parentheses) can never be injected;
 * each token is additionally double-quoted to force literal-term interpretation. Terms are OR-ed,
 * matching the shared BM25 ranker's any-term semantics. Returns null for an empty/whitespace query,
 * which the caller must treat as "no matches" without touching SQL.
 */
export function buildFtsMatchExpression(text: string): { match: string; terms: string[] } | null {
  const terms = uniqueTokens(text);
  if (terms.length === 0) {
    return null;
  }
  const match = terms.map((term) => `"${term}"`).join(' OR ');
  return { match, terms };
}
