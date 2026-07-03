/** Format an ISO-8601 instant for display. Parsing a given string is deterministic (no wall clock). */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Format a 0..1 ratio as a whole-number percentage. */
export function formatPercent(ratio: number): string {
  const clamped = Math.max(0, Math.min(1, ratio));
  return `${Math.round(clamped * 100)}%`;
}

/** Format a relevance score compactly. */
export function formatScore(score: number): string {
  return score.toFixed(2);
}
