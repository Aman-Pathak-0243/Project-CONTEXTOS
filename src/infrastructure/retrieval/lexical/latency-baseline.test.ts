import { describe, expect, it } from 'vitest';
import { rankContextObjects } from './rank-context-objects';
import { aContextObject } from '@test-support/context-object-builder';

// Baseline the shipped lexical-ranking latency against PERFORMANCE.md §3.2 (Session-1's explicit
// goal). This measures the pure BM25 ranking over a synthetic corpus — the compute half of the read
// path (the IndexedDB read that precedes it is characterised separately in the E2E). Assertions use
// a generous ceiling so this guards against a scaling regression without flaking on shared CI.

const WORDS = [
  'database',
  'index',
  'auth',
  'spike',
  'retrieval',
  'context',
  'wasm',
  'opfs',
  'notes',
  'plan',
  'migration',
  'vector',
  'lexical',
  'ranking',
  'provenance',
];

function synth(seed: number, count: number): string {
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(WORDS[(seed * 7 + i * 13) % WORDS.length] as string);
  }
  return out.join(' ');
}

function corpus(n: number) {
  return Array.from({ length: n }, (_, i) =>
    aContextObject({
      id: `ctx-${i}`,
      title: synth(i, 4),
      body: synth(i + 3, 40),
      createdAt: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(),
    }),
  );
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx] as number;
}

function measure(size: number): { p50: number; p95: number } {
  const objects = corpus(size);
  const queries = ['database', 'auth retrieval', 'context wasm', 'ranking notes'];
  const timings: number[] = [];
  // Warm up, then measure several rounds.
  for (const q of queries) rankContextObjects(objects, { text: q });
  for (let round = 0; round < 15; round += 1) {
    for (const q of queries) {
      const t0 = performance.now();
      rankContextObjects(objects, { text: q });
      timings.push(performance.now() - t0);
    }
  }
  timings.sort((a, b) => a - b);
  return {
    p50: Number(percentile(timings, 50).toFixed(3)),
    p95: Number(percentile(timings, 95).toFixed(3)),
  };
}

describe('lexical retrieval latency baseline (PERFORMANCE.md §3.2)', () => {
  it('stays well within budget at the Typical corpus tier (~1,000 objects)', () => {
    const { p50, p95 } = measure(1000);
    console.log(
      `[baseline] lexical ranking @1000: p50=${p50}ms p95=${p95}ms (budget p50<=50, p95<=150)`,
    );
    expect(p95).toBeLessThan(150);
  });

  it('remains interactive at the Large corpus tier (~10,000 objects)', () => {
    const { p50, p95 } = measure(10_000);
    console.log(`[baseline] lexical ranking @10000: p50=${p50}ms p95=${p95}ms (budget p95<=250)`);
    expect(p95).toBeLessThan(600);
  });
});
