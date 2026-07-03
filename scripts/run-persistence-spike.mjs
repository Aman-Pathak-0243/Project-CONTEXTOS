// Drives the ADR-0004 SQLite-Wasm/OPFS+FTS5 spike in real browsers and prints machine-readable
// findings. Throwaway tooling (not part of the app). Usage:
//   node scripts/run-persistence-spike.mjs [chromium|firefox|webkit ...]
// With no arguments it runs ALL THREE engines — the ADR-0004 "browser support" exit criterion.
// The static server intentionally sends NO COOP/COEP headers: the OPFS SAHPool VFS must work
// without cross-origin isolation, because the shipped app is served without those headers.
import { createServer } from 'node:http';
import { readFile, copyFile, mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';
import { chromium, firefox, webkit } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const spikeDir = join(root, 'spike');
const vendorDir = join(spikeDir, 'vendor');
const engineDir = join(root, 'node_modules/@sqlite.org/sqlite-wasm/sqlite-wasm/jswasm');

const ENGINES = { chromium, firefox, webkit };

const MIME = {
  '.html': 'text/html',
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
};

async function gzipSize(path) {
  const tmp = `${path}.gz`;
  await pipeline(
    createReadStream(path),
    createGzip({ level: 9 }),
    (await import('node:fs')).createWriteStream(tmp),
  );
  const s = await stat(tmp);
  await (await import('node:fs/promises')).rm(tmp);
  return s.size;
}

async function driveSpike(page, url) {
  // First load: seeds + benchmarks. Second load in the SAME context: proves durability across
  // reload (OPFS persisted the DB).
  await page.goto(url);
  await page.waitForFunction(() => window.__SPIKE__ !== undefined, { timeout: 60_000 });
  const firstLoad = await page.evaluate(() => window.__SPIKE__);
  await page.reload();
  await page.waitForFunction(() => window.__SPIKE__ !== undefined, { timeout: 60_000 });
  const secondLoad = await page.evaluate(() => window.__SPIKE__);
  return {
    firstLoad,
    secondLoad,
    durabilityAcrossReload: secondLoad.persistedOnLoad >= firstLoad.corpusSize,
    ok: firstLoad.ok === true && secondLoad.ok === true,
  };
}

async function runOnBrowser(name, url) {
  const outcome = { browser: name, storageMode: 'ephemeral (default Playwright context)' };

  // Pass 1 — default (ephemeral / incognito-like) context, as any Playwright test would use it.
  const browser = await ENGINES[name].launch();
  try {
    const context = await browser.newContext();
    Object.assign(outcome, await driveSpike(await context.newPage(), url));
    await context.close();
  } catch (error) {
    outcome.ok = false;
    outcome.error = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  } finally {
    await browser.close();
  }
  if (outcome.ok) {
    return outcome;
  }

  // Pass 2 — a persistent profile, which is what a real (non-private-browsing) user session has.
  // WebKit disables OPFS entirely in ephemeral sessions (navigator.storage.getDirectory() throws),
  // so a failure above may say nothing about real Safari — distinguish the two honestly.
  const retry = { browser: name, storageMode: 'persistent profile (launchPersistentContext)' };
  const profileDir = await mkdtemp(join(tmpdir(), `spike-${name}-`));
  try {
    const context = await ENGINES[name].launchPersistentContext(profileDir);
    Object.assign(retry, await driveSpike(await context.newPage(), url));
    await context.close();
  } catch (error) {
    retry.ok = false;
    retry.error = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  } finally {
    await rm(profileDir, { recursive: true, force: true });
  }
  retry.ephemeralFailure =
    outcome.error ?? outcome.firstLoad?.error ?? 'spike reported ok=false in ephemeral context';
  return retry;
}

async function main() {
  const requested = process.argv.slice(2);
  const names = requested.length > 0 ? requested : Object.keys(ENGINES);
  for (const name of names) {
    if (ENGINES[name] === undefined) {
      throw new Error(`unknown browser "${name}" (expected: ${Object.keys(ENGINES).join(', ')})`);
    }
  }

  await mkdir(vendorDir, { recursive: true });
  await copyFile(join(engineDir, 'sqlite3.mjs'), join(vendorDir, 'sqlite3.mjs'));
  await copyFile(join(engineDir, 'sqlite3.wasm'), join(vendorDir, 'sqlite3.wasm'));

  const wasmBytes = (await stat(join(vendorDir, 'sqlite3.wasm'))).size;
  const wasmGz = await gzipSize(join(vendorDir, 'sqlite3.wasm'));
  const loaderBytes = (await stat(join(vendorDir, 'sqlite3.mjs'))).size;

  const server = createServer(async (req, res) => {
    try {
      const url = (req.url ?? '/').split('?')[0];
      const rel = url === '/' ? '/index.html' : url;
      const filePath = join(spikeDir, rel);
      const body = await readFile(filePath);
      // Deliberately NO COOP/COEP: the SAHPool VFS path must hold without cross-origin isolation.
      res.writeHead(200, {
        'content-type': MIME[extname(filePath)] ?? 'application/octet-stream',
      });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/index.html`;

  const findings = {
    wasmBytes,
    wasmGzipBytes: wasmGz,
    loaderBytes,
    crossOriginIsolation: 'none (no COOP/COEP headers served)',
    browsers: {},
  };
  try {
    for (const name of names) {
      findings.browsers[name] = await runOnBrowser(name, url);
    }
  } finally {
    server.close();
  }

  findings.allOk = names.every((name) => findings.browsers[name].ok === true);
  console.log(JSON.stringify(findings, null, 2));
  if (!findings.allOk) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
