import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { ServicesProvider } from '../services-context';
import { createTestServices } from '@test-support/create-test-services';
import { type AppServices } from '../services-context';

function renderApp(): { services: AppServices; container: HTMLElement } {
  const services = createTestServices();
  const { container } = render(
    <ServicesProvider services={services}>
      <App />
    </ServicesProvider>,
  );
  return { services, container };
}

describe('App', () => {
  it('has no axe accessibility violations on first render', async () => {
    const { container } = renderApp();
    const results = await axe(container);
    expect(results.violations).toEqual([]);
  });

  it('captures, retrieves, and turns an opened result into a meaningful retrieval', async () => {
    const user = userEvent.setup();
    const { services } = renderApp();

    // Capture
    await user.type(screen.getByLabelText(/title/i), 'Database indexing');
    await user.type(screen.getByLabelText(/content/i), 'covering indexes for reads');
    await user.click(screen.getByRole('button', { name: /capture/i }));

    // Retrieve
    await user.type(screen.getByRole('searchbox', { name: /search your context/i }), 'database');
    const result = await screen.findByRole('button', { name: /database indexing/i });

    // Act on the result → opens the detail dialog (this is "acting on" the result).
    await user.click(result);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    // The North Star moves to 1 in the use case.
    await waitFor(async () => {
      expect((await services.getNorthStar.execute()).meaningfulRetrievals).toBe(1);
    });

    // Close the dialog (it aria-hides the background while open), then assert the visible metric.
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const meaningful = screen.getByRole('group', { name: /meaningful retrievals/i });
    await waitFor(() => {
      expect(within(meaningful).getByText('1')).toBeInTheDocument();
    });
  });

  it('editing from the detail dialog refreshes the recent list with the new title', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.type(screen.getByLabelText(/^title/i), 'Draft thought');
    await user.click(screen.getByRole('button', { name: /capture/i }));

    const recent = await screen.findByRole('list', { name: /recent context/i });
    await user.click(within(recent).getByRole('button', { name: /draft thought/i }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /edit/i }));
    const form = within(dialog).getByRole('form', { name: /edit context object/i });
    const title = within(form).getByLabelText(/title/i);
    await user.clear(title);
    await user.type(title, 'Considered position');
    await user.click(within(form).getByRole('button', { name: /save changes/i }));

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const refreshed = screen.getByRole('list', { name: /recent context/i });
    expect(
      within(refreshed).getByRole('button', { name: /considered position/i }),
    ).toBeInTheDocument();
  });
});
