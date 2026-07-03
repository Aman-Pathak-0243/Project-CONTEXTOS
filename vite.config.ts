import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

// Strict Content-Security-Policy for the shipped app (SECURITY.md: defence-in-depth behind React's
// XSS-safe rendering). No inline scripts; local-first so no remote origins. Injected only into the
// production build — the dev server needs react-refresh's inline preamble. `frame-ancestors` also
// belongs in an HTTP header at the host (meta can't fully cover clickjacking); documented in SECURITY.
// `wasm-unsafe-eval` (ADR-0011, SECURITY §5.1): permits WebAssembly compilation ONLY — required by
// the sqlite-wasm engine; it does NOT enable JavaScript eval/Function (that would be 'unsafe-eval').
const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; " +
  "form-action 'self'; frame-ancestors 'none'";

function cspPlugin(): Plugin {
  return {
    name: 'contextos-csp',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (ctx.server !== undefined) {
          return html; // dev server: skip CSP so HMR/react-refresh works
        }
        return html.replace(
          '</head>',
          `    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n  </head>`,
        );
      },
    },
  };
}

// ContextOS build config (ADR-0003: React 18 + Vite SPA, minimal config; ADR-0009: Vite is the build/dev tool).
// Cross-layer path aliases mirror tsconfig.json so ESLint's import-boundary rules can enforce the Dependency Rule.
export default defineConfig({
  plugins: [react(), cspPlugin()],
  resolve: {
    alias: {
      '@domain': fileURLToPath(new URL('./src/domain', import.meta.url)),
      '@application': fileURLToPath(new URL('./src/application', import.meta.url)),
      '@infrastructure': fileURLToPath(new URL('./src/infrastructure', import.meta.url)),
      '@presentation': fileURLToPath(new URL('./src/presentation', import.meta.url)),
      '@test-support': fileURLToPath(new URL('./src/test-support', import.meta.url)),
    },
  },
  build: {
    // Static-asset build that runs entirely on-device (ADR-0003). No SSR.
    target: 'es2022',
    sourcemap: true,
  },
  worker: {
    // The SQLite store runs in a module Worker (ADR-0011); ES format keeps its imports intact.
    format: 'es',
  },
  optimizeDeps: {
    // sqlite-wasm locates its .wasm relative to its own module URL; pre-bundling would break that.
    exclude: ['@sqlite.org/sqlite-wasm'],
  },
  server: { port: 5173 },
  preview: { port: 4173 },
  test: {
    // Vitest reuses this Vite config/transforms (ADR-0007). Unit + component tiers only; E2E is Playwright.
    globals: false,
    environment: 'jsdom',
    setupFiles: ['./src/test-support/vitest.setup.ts'],
    include: ['src/**/*.{test,contract.test}.{ts,tsx}'],
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      // Coverage is measured over the source we own; config/entry/type-only files are excluded.
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.{test,contract.test}.{ts,tsx}',
        'src/test-support/**',
        'src/**/index.ts',
        'src/main.tsx',
        'src/vite-env.d.ts',
        // The Worker entry is a thin shell over unit-tested modules (sqlite-operations/-statements)
        // and cannot execute under jsdom/node (OPFS is browser-Worker-only); it is exercised
        // end-to-end by the Playwright E2E on Chromium and Firefox (ADR-0011 §8).
        'src/infrastructure/persistence/sqlite/sqlite-worker.ts',
      ],
      // Provisional floors per TESTING.md. Domain/Application carry the highest expectation;
      // these are the repo-wide floors that CI enforces from the first slice onward.
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});
