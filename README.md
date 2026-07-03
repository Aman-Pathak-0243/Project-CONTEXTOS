# ContextOS

A local-first personal knowledge engine. Capture what you learn as structured **Context Objects**, then retrieve it instantly through full-text search, tags, links, and backlinks — entirely offline, with all data stored on-device.

> **Note for reviewers:** This repository is shared for code-review and evaluation purposes only. Product documentation, roadmap, and business materials are intentionally excluded. See [Copyright](#copyright).

## What it does

- **Capture** — save knowledge as Context Objects with a title, body, and tags.
- **Retrieve** — keyword search over everything you've captured, ranked and instant, powered by SQLite FTS5 running in the browser.
- **Connect** — link related contexts to each other; every link automatically surfaces as a backlink on the other side.
- **Browse** — explore your knowledge by tag, or walk the link graph between contexts.
- **Own your data** — no server, no account, no network calls. Everything persists locally in your browser via OPFS.

## Architecture

The codebase follows a hexagonal (ports & adapters) architecture with strict layering — the domain knows nothing about React or the browser, and storage engines are swappable behind a repository port:

```
src/
├── domain/           # Pure business logic: Context Object model, value objects, errors
├── application/      # Use cases and DTOs; depends only on domain + ports
│   └── ports/        # Repository interfaces (the "hexagon" boundary)
├── infrastructure/   # Adapters implementing the ports
│   ├── persistence/  # SQLite-Wasm (OPFS + FTS5) primary store,
│   │                 # IndexedDB (Dexie) fallback, in-memory for tests
│   └── retrieval/    # Lexical search implementation
└── presentation/     # React components, hooks, view models; wired via a
                      # composition root + services context
```

Key design decisions:

- **SQLite-Wasm over OPFS as the primary store.** Full-text search runs in a dedicated Web Worker speaking a typed message protocol, keeping the UI thread free. FTS5 provides ranked keyword retrieval without any server.
- **Graceful degradation.** Browsers without OPFS support fall back to an IndexedDB-backed store implementing the same repository contract.
- **Contract tests.** Every repository implementation (SQLite, IndexedDB, in-memory) is verified against a single shared contract-test suite, so adapters are provably interchangeable.
- **Composition root.** All wiring happens in one place; components receive services through context, which makes the entire app testable with in-memory doubles.

## Tech stack

| Layer | Choice |
|---|---|
| UI | React 18, Radix UI primitives, Tailwind CSS |
| Language | TypeScript (strict), ESM |
| Storage | SQLite-Wasm 3.49 (OPFS + FTS5), Dexie/IndexedDB fallback |
| Build | Vite |
| Unit / contract tests | Vitest + Testing Library |
| End-to-end tests | Playwright, with axe-core accessibility audits |
| Quality gates | ESLint (zero warnings), Prettier, `tsc --noEmit` |

## Getting started

Requires Node ≥ 20.11 and pnpm 9.

```bash
pnpm install
pnpm dev          # start the dev server
```

Other useful commands:

```bash
pnpm verify       # lint + format check + typecheck + unit tests + build
pnpm test         # unit and contract tests
pnpm e2e          # Playwright end-to-end suite
pnpm build        # production build
```

## Testing

- **Unit tests** cover the domain model and application use cases in isolation.
- **Contract tests** run the same suite against all three repository implementations, including latency baselines for the SQLite store.
- **E2E tests** exercise the real app in a browser: capture → retrieve, editing and linking, tag browsing and backlinks — each spec also runs an automated accessibility audit.

## Copyright

© 2026 Aman Pathak. **All rights reserved.**

This source code is made available for viewing and evaluation only. No license is granted to copy, modify, distribute, or reuse any part of this repository, in whole or in part, without prior written permission from the author.
