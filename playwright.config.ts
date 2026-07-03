import { defineConfig, devices } from '@playwright/test';

const IS_CI = process.env.CI !== undefined && process.env.CI !== '';

/**
 * Playwright E2E (ADR-0007): drive the BUILT app in a real browser to validate the capture→retrieve
 * loop and local-first persistence across reload — the things jsdom cannot verify. Kept deliberately
 * small / high-value (the narrow top of the test pyramid).
 *
 * Three engines (ADR-0011): Chromium and Firefox boot the primary SQLite/OPFS store; WebKit's
 * ephemeral test contexts refuse OPFS (see the S02 spike addendum), so the WebKit run exercises the
 * automatic Dexie/IndexedDB fallback — both adapters are therefore E2E-verified on every run.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: IS_CI,
  retries: IS_CI ? 1 : 0,
  reporter: IS_CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    // Invoke pnpm through Corepack so the server starts whether or not a `pnpm` shim is on PATH.
    command: 'corepack pnpm build && corepack pnpm preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !IS_CI,
    timeout: 120_000,
  },
});
