import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// The Session-4 journey in a real browser (ADR-0012): capture tagged objects → browse the tag
// catalogue → filter by tag → open a result → link two objects and walk the edge BACKWARDS via
// the "Linked from" panel → everything (projections included) survives a reload → editing tags
// updates the catalogue and the filtered list. Runs on all three engines, so the SQLite edge/tag
// projection tables (Chromium/Firefox) and the Dexie scan fallback (WebKit) both prove the slice —
// the WebKit run is the only automated browser coverage of the Dexie implementations (TD-0012).

async function captureObject(page: Page, title: string, body: string, tags: string): Promise<void> {
  await page.getByLabel(/^title/i).fill(title);
  await page.getByLabel(/content/i).fill(body);
  // Role-scoped: the bare label "Tags" also matches the tag-catalogue list once tags exist.
  await page.getByRole('textbox', { name: 'Tags' }).fill(tags);
  await page.getByRole('button', { name: 'Capture' }).click();
  await expect(page.getByRole('list', { name: 'Recent context' })).toContainText(title);
}

test('browse by tag → open → backlinks navigate the edge backwards → projections survive reload → tag edits follow', async ({
  page,
}) => {
  await page.goto('/');

  await captureObject(
    page,
    'Postgres tuning guide',
    'Autovacuum and fillfactor.',
    'database, performance',
  );
  await captureObject(page, 'Vacuum strategy', 'Nightly vacuum analyze.', 'database');

  // The tag catalogue reflects both captures, most used first.
  const tags = page.getByRole('list', { name: 'Tags' });
  const databaseChip = tags.getByRole('button', { name: 'Browse tag “database” — 2 objects' });
  await expect(databaseChip).toBeVisible();
  await expect(
    tags.getByRole('button', { name: 'Browse tag “performance” — 1 object' }),
  ).toBeVisible();

  // Filtering by tag replaces the recent list with the tagged objects.
  await databaseChip.click();
  await expect(page.getByText('Browsing tag “database” — 2 objects.')).toBeVisible();
  const tagged = page.getByRole('list', { name: 'Tagged context objects' });
  await expect(tagged).toContainText('Postgres tuning guide');
  await expect(tagged).toContainText('Vacuum strategy');
  await expect(page.getByRole('list', { name: 'Recent context' })).toBeHidden();

  // Opening from the tag browse works like any open (and is deliberately not a metric event).
  await tagged.getByRole('button', { name: /postgres tuning guide/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Postgres tuning guide' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Clear tag filter' }).click();
  await expect(page.getByRole('list', { name: 'Recent context' })).toBeVisible();

  // Create a directed edge, then walk it BACKWARDS from the target's "Linked from" panel.
  await page.getByRole('button', { name: /vacuum strategy/i }).click();
  await dialog.getByLabel('Link to').fill('tuning');
  await dialog.getByLabel('Relationship').selectOption('depends-on');
  await dialog
    .getByRole('list', { name: 'Link suggestions' })
    .getByRole('button', { name: /postgres tuning guide/i })
    .click();
  await expect(dialog.getByRole('list', { name: 'Linked context objects' })).toContainText(
    'Postgres tuning guide',
  );
  await page.keyboard.press('Escape');

  await page
    .getByRole('button', { name: /postgres tuning guide/i })
    .first()
    .click();
  const backlinks = dialog.getByRole('list', { name: 'Objects linking here' });
  await expect(backlinks).toContainText('depends on');
  await expect(backlinks).toContainText('Vacuum strategy');
  await backlinks.getByRole('button', { name: 'Vacuum strategy', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Vacuum strategy' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Reload: the tag catalogue and the backlink both come from the durable store (on SQLite that
  // is the projection tables — this pins the backfill/maintenance on the real engine per browser).
  await page.reload();
  await expect(
    page.getByRole('list', { name: 'Tags' }).getByRole('button', {
      name: 'Browse tag “database” — 2 objects',
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: /postgres tuning guide/i }).click();
  await expect(dialog.getByRole('list', { name: 'Objects linking here' })).toContainText(
    'Vacuum strategy',
  );
  await page.keyboard.press('Escape');

  // Editing tags updates the catalogue and the filtered list (projection follows the upsert).
  await page.getByRole('button', { name: /vacuum strategy/i }).click();
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog
    .getByRole('form', { name: 'Edit context object' })
    .getByLabel(/tags/i)
    .fill('maintenance');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByRole('heading', { name: 'Vacuum strategy' })).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(
    page.getByRole('list', { name: 'Tags' }).getByRole('button', {
      name: 'Browse tag “database” — 1 object',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Tags' }).getByRole('button', {
      name: 'Browse tag “maintenance” — 1 object',
    }),
  ).toBeVisible();
  await page
    .getByRole('list', { name: 'Tags' })
    .getByRole('button', { name: 'Browse tag “database” — 1 object' })
    .click();
  const refiltered = page.getByRole('list', { name: 'Tagged context objects' });
  await expect(refiltered).toContainText('Postgres tuning guide');
  await expect(refiltered).not.toContainText('Vacuum strategy');
});

test('the tag browse surfaces and the backlinks panel have no WCAG 2.1 A/AA axe violations', async ({
  page,
}) => {
  await page.goto('/');
  await captureObject(page, 'Axe target', 'Body for the audit.', 'audit');
  await captureObject(page, 'Axe source', 'Links to the target.', 'audit');

  // Catalogue + active filter on the main screen.
  await page.getByRole('button', { name: 'Browse tag “audit” — 2 objects' }).click();
  await expect(page.getByRole('list', { name: 'Tagged context objects' })).toBeVisible();
  const mainScreen = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(mainScreen.violations).toEqual([]);

  // Dialog with a populated "Linked from" panel.
  const dialog = page.getByRole('dialog');
  await page
    .getByRole('list', { name: 'Tagged context objects' })
    .getByRole('button', { name: /axe source/i })
    .click();
  await dialog.getByLabel('Link to').fill('target');
  await dialog
    .getByRole('list', { name: 'Link suggestions' })
    .getByRole('button', { name: /axe target/i })
    .click();
  await expect(dialog.getByRole('list', { name: 'Linked context objects' })).toContainText(
    'Axe target',
  );
  await page.keyboard.press('Escape');
  await page
    .getByRole('list', { name: 'Tagged context objects' })
    .getByRole('button', { name: /axe target/i })
    .click();
  await expect(dialog.getByRole('list', { name: 'Objects linking here' })).toContainText(
    'Axe source',
  );
  const withBacklinks = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(withBacklinks.violations).toEqual([]);
});
