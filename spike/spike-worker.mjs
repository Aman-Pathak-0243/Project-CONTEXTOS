// ADR-0004 feasibility spike (THROWAWAY — not shipped; Rule for spikes). Runs inside a dedicated
// Worker because OPFS synchronous access handles are Worker-only. Evaluates the primary target
// adapter — SQLite-Wasm on OPFS with FTS5/BM25 — against the ADR-0004 exit criteria: does it load,
// persist across reload, and return relevant results at interactive latency on a personal corpus?
import sqlite3InitModule from './vendor/sqlite3.mjs';

const log = (msg) => {
  // Progress messages are optional; the final result is posted back to the page.
  void msg;
};

const CORPUS_SIZE = 1000;
const QUERY_TERMS = ['database', 'auth', 'retrieval', 'context', 'wasm', 'index', 'notes', 'plan'];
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
  'workspace',
  'session',
  'handoff',
  'latency',
  'coverage',
];

function synthText(seed, count) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push(WORDS[(seed * 7 + i * 13) % WORDS.length]);
  }
  return out.join(' ');
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function run() {
  const result = {
    ok: false,
    vfs: 'opfs-sahpool',
    corpusSize: CORPUS_SIZE,
    persistedOnLoad: 0,
    seeded: false,
    queryLatencyMs: {},
    sampleTopIds: [],
    error: null,
  };

  try {
    log('initialising sqlite3 wasm…');
    const sqlite3 = await sqlite3InitModule();
    result.sqliteVersion = sqlite3.version.libVersion;
    log(`sqlite ${result.sqliteVersion}`);

    log('installing OPFS SAHPool VFS (no COOP/COEP required)…');
    const poolUtil = await sqlite3.installOpfsSAHPoolVfs({ name: 'contextos-spike-pool' });
    result.opfsAvailable = true;

    const db = new poolUtil.OpfsSAHPoolDb('/contextos-spike.db');

    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS ctx_fts
      USING fts5(id UNINDEXED, title, body, tokenize='unicode61');
    `);

    // Durability check: how many rows already exist from a previous page load?
    const countRows = [];
    db.exec({ sql: 'SELECT count(*) AS n FROM ctx_fts', rowMode: 'object', resultRows: countRows });
    result.persistedOnLoad = Number(countRows[0]?.n ?? 0);
    log(`rows already persisted on load: ${result.persistedOnLoad}`);

    if (result.persistedOnLoad < CORPUS_SIZE) {
      log(`seeding ${CORPUS_SIZE} synthetic Context Objects…`);
      db.exec('DELETE FROM ctx_fts;');
      db.transaction((tx) => {
        for (let i = 0; i < CORPUS_SIZE; i += 1) {
          tx.exec({
            sql: 'INSERT INTO ctx_fts(id, title, body) VALUES ($id, $title, $body)',
            bind: {
              $id: `ctx-${i}`,
              $title: synthText(i, 4),
              $body: synthText(i + 3, 40),
            },
          });
        }
      });
      result.seeded = true;
    }

    log('running BM25 queries…');
    const timings = [];
    let lastTop = [];
    for (let round = 0; round < 6; round += 1) {
      for (const term of QUERY_TERMS) {
        const rows = [];
        const t0 = performance.now();
        db.exec({
          sql: 'SELECT id, bm25(ctx_fts) AS score FROM ctx_fts WHERE ctx_fts MATCH $q ORDER BY score LIMIT 20',
          bind: { $q: term },
          rowMode: 'object',
          resultRows: rows,
        });
        timings.push(performance.now() - t0);
        lastTop = rows.slice(0, 3).map((r) => r.id);
      }
    }
    timings.sort((a, b) => a - b);
    result.queryLatencyMs = {
      p50: Number(percentile(timings, 50).toFixed(3)),
      p95: Number(percentile(timings, 95).toFixed(3)),
      max: Number(timings[timings.length - 1].toFixed(3)),
      samples: timings.length,
    };
    result.sampleTopIds = lastTop;

    db.close();
    result.ok = true;
    log(`done: p50=${result.queryLatencyMs.p50}ms p95=${result.queryLatencyMs.p95}ms`);
  } catch (error) {
    result.error = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    log(`ERROR: ${result.error}`);
  }

  self.postMessage(result);
}

void run();
