import { tokenize, uniqueTokens } from './tokenizer';

/**
 * A document to rank: an id plus named text fields. Fields are boosted independently (title and
 * tags matter more than body), giving a lightweight BM25F-style ranking.
 */
export interface Bm25Document {
  readonly id: string;
  readonly fields: Readonly<Record<string, string>>;
}

export interface Bm25Options {
  /** Per-field term-frequency multipliers. Fields absent here default to a boost of 1. */
  readonly fieldBoosts?: Readonly<Record<string, number>>;
  /** BM25 term-frequency saturation parameter. */
  readonly k1?: number;
  /** BM25 length-normalisation parameter (0 = none, 1 = full). */
  readonly b?: number;
  /** Cap on the number of hits returned. */
  readonly limit?: number;
}

export interface Bm25Hit {
  readonly id: string;
  readonly score: number;
  readonly matchedTerms: string[];
}

const DEFAULT_FIELD_BOOSTS: Readonly<Record<string, number>> = { title: 3, tags: 2, body: 1 };
const DEFAULT_K1 = 1.2;
const DEFAULT_B = 0.75;

interface PreparedDoc {
  readonly id: string;
  /** Boost-weighted term frequency per term. */
  readonly tf: Map<string, number>;
  /** Boost-weighted document length. */
  readonly length: number;
}

function prepareDocument(doc: Bm25Document, boosts: Readonly<Record<string, number>>): PreparedDoc {
  const tf = new Map<string, number>();
  let length = 0;
  for (const [field, value] of Object.entries(doc.fields)) {
    const boost = boosts[field] ?? 1;
    if (boost === 0) {
      continue;
    }
    for (const term of tokenize(value)) {
      tf.set(term, (tf.get(term) ?? 0) + boost);
      length += boost;
    }
  }
  return { id: doc.id, tf, length };
}

/**
 * Rank documents against a keyword query using BM25 with per-field boosts. Deterministic and pure.
 * Returns hits with a positive score, most-relevant first; ties break by id for stable ordering.
 */
export function searchBm25(
  documents: ReadonlyArray<Bm25Document>,
  query: string,
  options: Bm25Options = {},
): Bm25Hit[] {
  const queryTerms = uniqueTokens(query);
  if (queryTerms.length === 0 || documents.length === 0) {
    return [];
  }

  const boosts = { ...DEFAULT_FIELD_BOOSTS, ...(options.fieldBoosts ?? {}) };
  const k1 = options.k1 ?? DEFAULT_K1;
  const b = options.b ?? DEFAULT_B;

  const prepared = documents.map((doc) => prepareDocument(doc, boosts));
  const totalLength = prepared.reduce((sum, doc) => sum + doc.length, 0);
  const avgdl = totalLength / prepared.length || 1;

  // Document frequency per query term.
  const df = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const doc of prepared) {
      if (doc.tf.has(term)) {
        count += 1;
      }
    }
    df.set(term, count);
  }

  const n = prepared.length;
  const hits: Bm25Hit[] = [];
  for (const doc of prepared) {
    let score = 0;
    const matchedTerms: string[] = [];
    for (const term of queryTerms) {
      const tf = doc.tf.get(term);
      if (tf === undefined || tf === 0) {
        continue;
      }
      const docFreq = df.get(term) ?? 0;
      // BM25 idf (always positive form): ln(1 + (N - df + 0.5) / (df + 0.5)).
      const idf = Math.log(1 + (n - docFreq + 0.5) / (docFreq + 0.5));
      const denom = tf + k1 * (1 - b + (b * doc.length) / avgdl);
      score += idf * ((tf * (k1 + 1)) / denom);
      matchedTerms.push(term);
    }
    if (score > 0) {
      hits.push({ id: doc.id, score, matchedTerms });
    }
  }

  // Tie-break by code-unit comparison (not locale-sensitive localeCompare) so ordering — and thus
  // which hits survive `limit` — is deterministic regardless of host locale.
  hits.sort((a, b2) => b2.score - a.score || (a.id < b2.id ? -1 : a.id > b2.id ? 1 : 0));
  return options.limit !== undefined ? hits.slice(0, Math.max(0, options.limit)) : hits;
}
