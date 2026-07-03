import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// The Session-3 journey in a real browser: capture two objects → link them (directed, typed edge)
// → follow the link inside the dialog → edit the linked object → everything survives a reload and
// the edit is re-indexed for retrieval (removed terms stop matching). Runs on all three engines,
// so both the SQLite primary store (Chromium/Firefox) and the Dexie fallback (WebKit) prove the
// edit/link slice end-to-end.

async function captureObject(page: Page, title: string, body: string): Promise<void> {
  await page.getByLabel(/^title/i).fill(title);
  await page.getByLabel(/content/i).fill(body);
  await page.getByRole('button', { name: 'Capture' }).click();
  await expect(page.getByRole('list', { name: 'Recent context' })).toContainText(title);
}

test('link two objects → navigate the edge → edit → persists and re-indexes across reload', async ({
  page,
}) => {
  await page.goto('/');

  await captureObject(page, 'Retry budget policy', 'Cap retries at three with backoff.');
  await captureObject(page, 'Incident 42 postmortem', 'Timeouts cascaded under load.');

  // Open the postmortem and link it to the policy it depends on.
  await page.getByRole('button', { name: /incident 42 postmortem/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await dialog.getByLabel('Link to').fill('policy');
  await dialog.getByLabel('Relationship').selectOption('depends-on');
  const suggestions = dialog.getByRole('list', { name: 'Link suggestions' });
  await suggestions.getByRole('button', { name: /retry budget policy/i }).click();

  const linked = dialog.getByRole('list', { name: 'Linked context objects' });
  await expect(linked).toContainText('depends on');
  await expect(linked).toContainText('Retry budget policy');

  // Follow the edge — the dialog now shows the target object.
  await linked.getByRole('button', { name: 'Retry budget policy', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Retry budget policy' })).toBeVisible();

  // Edit the target: retitle it (removing the word "budget" entirely).
  await dialog.getByRole('button', { name: 'Edit' }).click();
  const editForm = dialog.getByRole('form', { name: 'Edit context object' });
  await editForm.getByLabel(/^title/i).fill('Retry ceiling policy');
  await editForm.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByRole('heading', { name: 'Retry ceiling policy' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // The recent list reflects the edit without a reload.
  await expect(page.getByRole('list', { name: 'Recent context' })).toContainText(
    'Retry ceiling policy',
  );

  // Everything survives a reload: the edge, the edit, and the re-indexed search text.
  await page.reload();
  await page.getByRole('button', { name: /incident 42 postmortem/i }).click();
  await expect(dialog.getByRole('list', { name: 'Linked context objects' })).toContainText(
    'Retry ceiling policy',
  );

  // Unlink, and prove the removal is durable too (this pins the shrink direction on the real
  // store of every engine — including the Dexie fallback on WebKit).
  await dialog
    .getByRole('button', { name: 'Remove depends on link to “Retry ceiling policy”' })
    .click();
  await expect(dialog.getByText(/no links yet/i)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByRole('button', { name: /incident 42 postmortem/i }).click();
  await expect(dialog.getByText(/no links yet/i)).toBeVisible();
  await page.keyboard.press('Escape');

  const search = page.getByRole('searchbox', { name: /search your context/i });
  await search.fill('ceiling');
  await expect(page.getByRole('button', { name: /retry ceiling policy/i })).toBeVisible();

  // The removed term no longer matches anything — the index followed the edit.
  await search.fill('budget');
  await expect(page.getByRole('status').filter({ hasText: /^0 results/ })).toBeVisible();
});

test('the detail dialog (view and edit modes) has no WCAG 2.1 A/AA axe violations', async ({
  page,
}) => {
  await page.goto('/');
  await captureObject(page, 'Accessibility fixture', 'Body for the audit.');
  await page.getByRole('button', { name: /accessibility fixture/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/no links yet/i)).toBeVisible();

  const viewMode = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(viewMode.violations).toEqual([]);

  await dialog.getByRole('button', { name: 'Edit' }).click();
  await expect(dialog.getByRole('form', { name: 'Edit context object' })).toBeVisible();

  const editMode = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(editMode.violations).toEqual([]);
});
