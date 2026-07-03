import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { type ContextObject, type Tag } from '@domain';
import { TagBrowseSection } from './TagBrowseSection';
import { ServicesProvider, type AppServices } from '../services-context';
import { createTestServices } from '@test-support/create-test-services';

/** Mimics App's wiring: the active tag is lifted state, toggled by the section itself. */
function TagHarness({
  onOpen,
}: {
  readonly onOpen: (object: ContextObject) => void;
}): ReactElement {
  const [tag, setTag] = useState<Tag | null>(null);
  return <TagBrowseSection activeTag={tag} onSelectTag={setTag} onOpen={onOpen} dataVersion={0} />;
}

async function captureTagged(
  services: AppServices,
  title: string,
  tags: ReadonlyArray<string>,
): Promise<ContextObject> {
  const result = await services.captureContext.execute({ title, body: '', tags: [...tags] });
  if (!result.ok) {
    throw new Error(result.error.message);
  }
  return result.value;
}

function renderSection(
  services: AppServices,
  onOpen: (object: ContextObject) => void = () => undefined,
): HTMLElement {
  const { baseElement } = render(
    <ServicesProvider services={services}>
      <TagHarness onOpen={onOpen} />
    </ServicesProvider>,
  );
  return baseElement;
}

describe('TagBrowseSection', () => {
  it('shows a polished placeholder when the corpus has no tags', async () => {
    renderSection(createTestServices());
    expect(await screen.findByText(/no tags yet/i)).toBeInTheDocument();
  });

  it('lists the tag catalogue with counts, filters by a selected tag, and clears', async () => {
    const user = userEvent.setup();
    const services = createTestServices();
    await captureTagged(services, 'Postgres tuning', ['database', 'performance']);
    await captureTagged(services, 'Vacuum strategy', ['database']);
    const baseElement = renderSection(services);

    const tags = await screen.findByRole('list', { name: 'Tags' });
    const databaseChip = within(tags).getByRole('button', {
      name: 'Browse tag “database” — 2 objects',
    });
    expect(databaseChip).toHaveAttribute('aria-pressed', 'false');
    expect(
      within(tags).getByRole('button', { name: 'Browse tag “performance” — 1 object' }),
    ).toBeInTheDocument();

    await user.click(databaseChip);
    expect(await screen.findByText('Browsing tag “database” — 2 objects.')).toBeInTheDocument();
    const tagged = await screen.findByRole('list', { name: /tagged context objects/i });
    expect(within(tagged).getByText('Postgres tuning')).toBeInTheDocument();
    expect(within(tagged).getByText('Vacuum strategy')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Browse tag “database” — 2 objects' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect((await axe(baseElement)).violations).toEqual([]);

    await user.click(screen.getByRole('button', { name: /clear tag filter/i }));
    expect(screen.queryByRole('list', { name: /tagged context objects/i })).not.toBeInTheDocument();
  });

  it('selecting the active tag again toggles the filter off', async () => {
    const user = userEvent.setup();
    const services = createTestServices();
    await captureTagged(services, 'Postgres tuning', ['database']);
    renderSection(services);

    const chip = await screen.findByRole('button', { name: 'Browse tag “database” — 1 object' });
    await user.click(chip);
    expect(
      await screen.findByRole('list', { name: /tagged context objects/i }),
    ).toBeInTheDocument();
    await user.click(chip);
    expect(screen.queryByRole('list', { name: /tagged context objects/i })).not.toBeInTheDocument();
  });

  it('opens a tagged object through the provided handler (no metric event)', async () => {
    const user = userEvent.setup();
    const services = createTestServices();
    const captured = await captureTagged(services, 'Postgres tuning', ['database']);
    const onOpen = vi.fn();
    renderSection(services, onOpen);

    await user.click(
      await screen.findByRole('button', { name: 'Browse tag “database” — 1 object' }),
    );
    const tagged = await screen.findByRole('list', { name: /tagged context objects/i });
    await user.click(within(tagged).getByRole('button', { name: /postgres tuning/i }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen.mock.calls[0]?.[0]?.id).toBe(captured.id);

    // Browsing and opening by tag is metrics-free (TD-0020): the North Star is untouched.
    const snapshot = await services.getNorthStar.execute();
    expect(snapshot.meaningfulRetrievals).toBe(0);
  });
});
