import { contextRepositoryContract } from '@test-support/context-repository-contract';
import { InMemoryContextRepository } from './in-memory-context-repository';

/**
 * Register the shared ContextRepository contract (see @test-support/context-repository-contract)
 * for the in-memory adapter — the deterministic reference implementation. The SQLite adapter runs
 * the same suite against the real engine in sqlite/sqlite-context-repository.contract.test.ts;
 * the Dexie adapter is exercised in the Playwright E2E (a real browser store).
 */
contextRepositoryContract('InMemoryContextRepository', () => new InMemoryContextRepository());
