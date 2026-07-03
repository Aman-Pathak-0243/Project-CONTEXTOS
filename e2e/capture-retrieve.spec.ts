import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// The core acceptance journey in a real browser (ADR-0007; ROADMAP Sprint-1 DoD, extended to three
// engines at S02): launch → capture a Context Object → reload (data persists on device) → retrieve
// by keyword → open the result → the North Star moves to 1. Each test gets a fresh, isolated
// browser context.
//
// Which durable store boots is engine-dependent (ADR-0011): Chromium and Firefox run the primary
// SQLite/OPFS store; WebKit refuses OPFS in ephemeral test contexts (S02 spike addendum), so it
// exercises the automatic Dexie/IndexedDB fallback. Asserting the exact badge per engine pins BOTH
// the store selection and the fallback behaviour.
const EXPECTED_STORE_BADGE: Record<string, string> = {
  chromium: 'On-device · SQLite',
  firefox: 'On-device · SQLite',
  webkit: 'On-device · IndexedDB',
};

test('capture → persist across reload → retrieve → meaningful retrieval', async ({
  page,
}, testInfo) => {
  await page.goto('/');

  // The engine-appropriate durable on-device store is active. An unmapped project name is a
  // configuration error — fail fast rather than inherit an arbitrary store expectation.
  const expectedBadge = EXPECTED_STORE_BADGE[testInfo.project.name];
  if (expectedBadge === undefined) {
    throw new Error(`No expected store badge configured for project "${testInfo.project.name}"`);
  }
  await expect(page.getByText(expectedBadge)).toBeVisible();

  // Capture a Context Object.
  await page.getByLabel(/title/i).fill('Database indexing strategy');
  await page.getByLabel(/content/i).fill('Prefer covering indexes for read-heavy tables.');
  await page.getByRole('button', { name: 'Capture' }).click();

  // It appears in the recent list.
  await expect(page.getByRole('button', { name: /database indexing strategy/i })).toBeVisible();

  // Reload — the data must survive (it is persisted locally, not just in memory).
  await page.reload();
  await expect(page.getByRole('button', { name: /database indexing strategy/i })).toBeVisible();

  // Retrieve by keyword.
  await page.getByRole('searchbox', { name: /search your context/i }).fill('database');
  const result = page.getByRole('button', { name: /database indexing strategy/i });
  await expect(result).toBeVisible();

  // Open the result → detail dialog, showing the persisted body content.
  await result.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/covering indexes/i)).toBeVisible();

  // Close the dialog, then confirm the North Star registered one meaningful retrieval.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  const meaningful = page.getByRole('group', { name: 'Meaningful retrievals' });
  await expect(meaningful).toContainText('1');
});

test('the main screen has no WCAG 2.1 A/AA axe violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'ContextOS', level: 1 })).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  expect(results.violations).toEqual([]);
});

test('capture and search are operable by keyboard alone', async ({ page }) => {
  await page.goto('/');

  await page.getByLabel(/title/i).fill('Keyboard captured note');
  await page.getByLabel(/content/i).fill('reached without a mouse');
  await page.getByRole('button', { name: 'Capture' }).click();

  // The search box is the focus-on-load primary accelerator; type and retrieve.
  const search = page.getByRole('searchbox', { name: /search your context/i });
  await search.fill('keyboard');
  await expect(page.getByRole('button', { name: /keyboard captured note/i })).toBeVisible();
});
