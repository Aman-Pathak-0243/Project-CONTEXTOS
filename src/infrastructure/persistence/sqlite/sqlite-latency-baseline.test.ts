// @vitest-environment node
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { beforeAll, describe, expect, it } from 'vitest';
import { toRecord } from '../context-object-record';
import { aContextObject } from '@test-support/context-object-builder';
import { buildFtsMatchExpression } from './fts-match';
import { createSqliteOperations, type SqliteDatabaseLike } from './sqlite-operations';

// Baseline the SQLite adapter's search path against PERFORMANCE.md §3.2, mirroring the S01
// methodology used for the shared lexical ranker (latency-baseline.test.ts). This measures the
// REAL engine + the adapter's SQL and row mapping, in-process (Node, in-memory database) — i.e.
// everything except the postMessage hop and OPFS I/O, which the E2E exercises in real browsers.
// Assertions use a generous ceiling so this guards regressions without flaking on shared CI.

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

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx] as number;
}

let sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>>;

beforeAll(async () => {
  sqlite3 = await sqlite3InitModule();
});

/** Yield to the event loop so long corpus builds don't starve the Vitest worker RPC channel. */
async function breathe(iteration: number): Promise<void> {
  if (iteration % 250 === 249) {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  }
}

async function measure(size: number): Promise<{ p50: number; p95: number }> {
  const db = new sqlite3.oo1.DB(':memory:') as unknown as SqliteDatabaseLike;
  const operations = createSqliteOperations(db);
  let requestId = 1;
  for (let i = 0; i < size; i += 1) {
    operations.execute({
      id: requestId++,
      op: 'save',
      record: toRecord(
        aContextObject({
          id: `ctx-${i}`,
          title: synth(i, 4),
          body: synth(i + 3, 40),
          createdAt: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(),
        }),
      ),
    });
    await breathe(i);
  }

  const queries = ['database', 'auth retrieval', 'context wasm', 'ranking notes'];
  const timings: number[] = [];
  const run = (q: string): void => {
    const expression = buildFtsMatchExpression(q);
    if (expression === null) throw new Error('unexpected empty query in baseline');
    operations.execute({ id: requestId++, op: 'search', match: expression.match, limit: 20 });
  };
  for (const q of queries) run(q); // warm up
  for (let round = 0; round < 15; round += 1) {
    for (const q of queries) {
      const t0 = performance.now();
      run(q);
      timings.push(performance.now() - t0);
    }
  }
  timings.sort((a, b) => a - b);
  return {
    p50: Number(percentile(timings, 50).toFixed(3)),
    p95: Number(percentile(timings, 95).toFixed(3)),
  };
}

describe('SQLite FTS5 retrieval latency baseline (PERFORMANCE.md §3.2, ADR-0011)', () => {
  it('stays well within budget at the Typical corpus tier (~1,000 objects)', async () => {
    const { p50, p95 } = await measure(1000);
    console.log(
      `[baseline] sqlite fts5 search @1000: p50=${p50}ms p95=${p95}ms (budget p50<=50, p95<=150)`,
    );
    expect(p95).toBeLessThan(150);
  }, 60_000);

  it('remains interactive at the Large corpus tier (~10,000 objects)', async () => {
    const { p50, p95 } = await measure(10_000);
    console.log(
      `[baseline] sqlite fts5 search @10000: p50=${p50}ms p95=${p95}ms (budget p95<=250)`,
    );
    expect(p95).toBeLessThan(600);
  }, 120_000);
});

// Baseline the ADR-0012 edge/tag projection queries and the one-time backfill at the Large tier,
// with the same in-process caveats as above (no worker hop, no OPFS I/O). Every object carries two
// tags and (from the third on) two outgoing edges, so at 10k objects the projections hold ~20k
// edge rows and ~20k tag rows over 15 distinct tags — a deliberately edge-heavy corpus.
describe('SQLite edge/tag projection latency baseline (ADR-0012)', () => {
  it('answers backlink and tag queries interactively and backfills within the boot window at ~10,000 objects', async () => {
    const db = new sqlite3.oo1.DB(':memory:') as unknown as SqliteDatabaseLike;
    const operations = createSqliteOperations(db);
    let requestId = 1;
    const size = 10_000;
    for (let i = 0; i < size; i += 1) {
      const relationships =
        i >= 2
          ? [
              { kind: 'depends-on', targetId: `ctx-${i - 1}` },
              { kind: 'relates-to', targetId: `ctx-${i - 2}` },
            ]
          : [];
      operations.execute({
        id: requestId++,
        op: 'save',
        record: toRecord(
          aContextObject({
            id: `ctx-${i}`,
            title: synth(i, 4),
            body: synth(i + 3, 40),
            tags: [WORDS[i % WORDS.length] as string, WORDS[(i * 3 + 1) % WORDS.length] as string],
            relationships,
            createdAt: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(),
          }),
        ),
      });
      await breathe(i);
    }

    const timeRounds = (run: () => void): { p50: number; p95: number } => {
      run(); // warm up
      const timings: number[] = [];
      for (let round = 0; round < 30; round += 1) {
        const t0 = performance.now();
        run();
        timings.push(performance.now() - t0);
      }
      timings.sort((a, b) => a - b);
      return {
        p50: Number(percentile(timings, 50).toFixed(3)),
        p95: Number(percentile(timings, 95).toFixed(3)),
      };
    };

    let probe = 0;
    const backlinks = timeRounds(() => {
      probe = (probe + 997) % (size - 2);
      operations.execute({
        id: requestId++,
        op: 'list-backlinks',
        contextId: `ctx-${probe}`,
        kind: null,
      });
    });
    const tags = timeRounds(() => {
      operations.execute({ id: requestId++, op: 'list-tags' });
    });
    const byTag = timeRounds(() => {
      operations.execute({
        id: requestId++,
        op: 'list-by-tag',
        tag: WORDS[probe % WORDS.length] as string,
      });
    });
    console.log(
      `[baseline] sqlite edge/tag @10000: listBacklinks p50=${backlinks.p50}ms p95=${backlinks.p95}ms · ` +
        `listTags p50=${tags.p50}ms p95=${tags.p95}ms · listByTag p50=${byTag.p50}ms p95=${byTag.p95}ms`,
    );
    expect(backlinks.p95).toBeLessThan(150);
    expect(tags.p95).toBeLessThan(150);
    // listByTag materialises ~1,300 full rows per query on this corpus (10k objects / 15 tags × 2
    // tags each) — still asserted interactive, with the generous shared-CI ceiling.
    expect(byTag.p95).toBeLessThan(300);

    // The one-time backfill (ADR-0012 §3 risk): simulate a legacy database — flag unset, empty
    // projection tables, 10k JSON rows — and time the boot that rebuilds everything.
    db.exec({ sql: "DELETE FROM meta WHERE key = 'edge-projection'" });
    db.exec({ sql: 'DELETE FROM context_edges' });
    db.exec({ sql: 'DELETE FROM context_tags' });
    const t0 = performance.now();
    createSqliteOperations(db);
    const backfillMs = Number((performance.now() - t0).toFixed(1));
    console.log(
      `[baseline] sqlite edge/tag backfill @10000 (~20k edges + ~20k tag rows): ${backfillMs}ms (client boot window 8000ms)`,
    );
    expect(backfillMs).toBeLessThan(5000);

    // Sanity: the rebuilt projections answer the same queries.
    const rebuilt = operations.execute({
      id: requestId++,
      op: 'list-backlinks',
      contextId: `ctx-${size - 2}`,
      kind: null,
    });
    expect(rebuilt.map((record) => record.id)).toEqual([`ctx-${size - 1}`]);
  }, 120_000);
});
