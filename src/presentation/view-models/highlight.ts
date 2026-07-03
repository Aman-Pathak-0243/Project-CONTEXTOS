/** A run of text that is either a matched query term or plain surrounding text. */
export interface HighlightSegment {
  readonly text: string;
  readonly match: boolean;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * Split `text` into segments, marking whole-token occurrences of any of `terms` as matches. Pure
 * and framework-free so the retrieve-highlight behaviour is unit-testable. The Presentation layer
 * renders these segments as React text nodes (never dangerouslySetInnerHTML) so highlighting stays
 * XSS-safe by construction (SECURITY.md).
 */
export function highlightSegments(text: string, terms: ReadonlyArray<string>): HighlightSegment[] {
  const cleaned = terms.filter((term) => term.length > 0).map(escapeRegExp);
  if (cleaned.length === 0 || text.length === 0) {
    return [{ text, match: false }];
  }

  // Match each term only at token boundaries so "cat" does not light up inside "category".
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${cleaned.join('|')})(?![\\p{L}\\p{N}])`,
    'giu',
  );

  const segments: HighlightSegment[] = [];
  let lastIndex = 0;
  for (let m = pattern.exec(text); m !== null; m = pattern.exec(text)) {
    if (m.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, m.index), match: false });
    }
    segments.push({ text: m[0], match: true });
    lastIndex = m.index + m[0].length;
    if (m[0].length === 0) {
      pattern.lastIndex += 1;
    }
  }
  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), match: false });
  }
  return segments;
}

/**
 * Build a short snippet of `body` centred on the first matched term (or the start when nothing
 * matches), for dense, scannable result cards.
 */
export function snippet(body: string, terms: ReadonlyArray<string>, radius = 120): string {
  if (body.length <= radius * 2) {
    return body;
  }
  const lower = body.toLowerCase();
  let hit = -1;
  for (const term of terms) {
    const at = lower.indexOf(term.toLowerCase());
    if (at !== -1 && (hit === -1 || at < hit)) {
      hit = at;
    }
  }
  if (hit === -1) {
    return `${body.slice(0, radius * 2).trimEnd()}…`;
  }
  const start = Math.max(0, hit - radius);
  const end = Math.min(body.length, hit + radius);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < body.length ? '…' : '';
  return `${prefix}${body.slice(start, end).trim()}${suffix}`;
}
