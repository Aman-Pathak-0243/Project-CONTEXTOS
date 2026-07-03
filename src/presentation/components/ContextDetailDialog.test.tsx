import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { useState, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { type ContextObject } from '@domain';
import { FindLinkTargets } from '@application';
import { ContextDetailDialog } from './ContextDetailDialog';
import { ServicesProvider, type AppServices } from '../services-context';
import { createTestServices } from '@test-support/create-test-services';

/** Mimics App's dialog wiring: mutations replace the shown object, navigation swaps it. */
function DialogHarness({ initial }: { readonly initial: ContextObject }): ReactElement {
  const [selected, setSelected] = useState<ContextObject | null>(initial);
  return (
    <ContextDetailDialog
      object={selected}
      terms={[]}
      open={selected !== null}
      onOpenChange={(open) => {
        if (!open) {
          setSelected(null);
        }
      }}
      onObjectMutated={(updated) => setSelected(updated)}
      onNavigate={(target) => setSelected(target)}
    />
  );
}

async function capture(services: AppServices, title: string, body = ''): Promise<ContextObject> {
  const result = await services.captureContext.execute({ title, body });
  if (!result.ok) {
    throw new Error(result.error.message);
  }
  return result.value;
}

function renderDialog(services: AppServices, object: ContextObject): HTMLElement {
  const { baseElement } = render(
    <ServicesProvider services={services}>
      <DialogHarness initial={object} />
    </ServicesProvider>,
  );
  return baseElement;
}

describe('ContextDetailDialog', () => {
  it('has no axe accessibility violations with the linked-context panel shown', async () => {
    const services = createTestServices();
    const source = await capture(services, 'Alpha protocol', 'body text');
    const baseElement = renderDialog(services, source);
    await screen.findByText(/no links yet/i);
    expect((await axe(baseElement)).violations).toEqual([]);
  });

  it('edits title, body and tags through the edit form and returns to view mode', async () => {
    const user = userEvent.setup();
    const services = createTestServices();
    const source = await capture(services, 'Alpha protocol', 'original body');
    renderDialog(services, source);

    await user.click(screen.getByRole('button', { name: /edit/i }));
    const form = screen.getByRole('form', { name: /edit context object/i });
    const title = within(form).getByLabelText(/title/i);
    await user.clear(title);
    await user.type(title, 'Alpha protocol v2');
    await user.type(within(form).getByLabelText(/tags/i), 'spike, wasm');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    // Back in view mode with the updated aggregate…
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(within(dialog).getByText('Alpha protocol v2')).toBeInTheDocument();
    });
    expect(within(dialog).getByText('spike')).toBeInTheDocument();
    // The confirmation is announced inside the dialog, not via the global toast.
    expect(within(dialog).getByText('Updated “Alpha protocol v2”')).toBeInTheDocument();

    // …and the edit is persisted, not just displayed.
    const recent = await services.listRecentContexts.execute();
    expect(recent[0]?.title).toBe('Alpha protocol v2');
  });

  it('surfaces a validation failure honestly and keeps the user in the form', async () => {
    const user = userEvent.setup();
    const services = createTestServices();
    const source = await capture(services, 'Alpha protocol');
    renderDialog(services, source);

    await user.click(screen.getByRole('button', { name: /edit/i }));
    const form = screen.getByRole('form', { name: /edit context object/i });
    await user.type(within(form).getByLabelText(/tags/i), 'x'.repeat(41));
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('form', { name: /edit context object/i })).toBeInTheDocument();
  });

  it('shows incoming links ("Linked from") and navigates to the source object', async () => {
    const user = userEvent.setup();
    const services = createTestServices();
    const target = await capture(services, 'Target note');
    const source = await capture(services, 'Source note');
    const linked = await services.linkContexts.execute({
      sourceId: source.id,
      targetId: target.id,
      kind: 'depends-on',
    });
    if (!linked.ok) {
      throw new Error(linked.error.message);
    }
    const baseElement = renderDialog(services, target);

    const backlinks = await screen.findByRole('list', { name: /objects linking here/i });
    expect(within(backlinks).getByText('depends on')).toBeInTheDocument();
    expect((await axe(baseElement)).violations).toEqual([]);

    // Walking the edge backwards: the dialog swaps to the linking source…
    await user.click(within(backlinks).getByRole('button', { name: 'Source note' }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(within(dialog).getByRole('heading', { name: 'Source note' })).toBeInTheDocument();
    });
    // …whose own backlinks panel is honestly empty.
    expect(await within(dialog).findByText(/nothing links here yet/i)).toBeInTheDocument();
  });

  it('links another object through the picker and lists it with its kind', async () => {
    const user = userEvent.setup();
    const services = createTestServices();
    await capture(services, 'Beta notes');
    const source = await capture(services, 'Alpha protocol');
    renderDialog(services, source);

    await user.type(screen.getByLabelText(/link to/i), 'beta');
    await user.selectOptions(screen.getByLabelText(/relationship/i), 'depends-on');
    const suggestions = await screen.findByRole('list', { name: /link suggestions/i });
    await user.click(within(suggestions).getByRole('button', { name: /beta notes/i }));

    const linked = await screen.findByRole('list', { name: /linked context objects/i });
    expect(within(linked).getByText('depends on')).toBeInTheDocument();
    expect(within(linked).getByRole('button', { name: 'Beta notes' })).toBeInTheDocument();
    expect(screen.getByText('Linked to “Beta notes”')).toBeInTheDocument();
  });

  it('removes a link from the panel', async () => {
    const user = userEvent.setup();
    const services = createTestServices();
    const target = await capture(services, 'Beta notes');
    const source = await capture(services, 'Alpha protocol');
    const linked = await services.linkContexts.execute({
      sourceId: source.id,
      targetId: target.id,
      kind: 'relates-to',
    });
    if (!linked.ok) {
      throw new Error(linked.error.message);
    }
    renderDialog(services, linked.value);

    await user.click(
      await screen.findByRole('button', { name: /remove relates to link to “beta notes”/i }),
    );

    await screen.findByText(/no links yet/i);
    expect(screen.getByText('Removed link to “Beta notes”')).toBeInTheDocument();
  });

  it('navigates the dialog to a linked object', async () => {
    const user = userEvent.setup();
    const services = createTestServices();
    const target = await capture(services, 'Beta notes');
    const source = await capture(services, 'Alpha protocol');
    const linked = await services.linkContexts.execute({
      sourceId: source.id,
      targetId: target.id,
      kind: 'relates-to',
    });
    if (!linked.ok) {
      throw new Error(linked.error.message);
    }
    renderDialog(services, linked.value);

    const list = await screen.findByRole('list', { name: /linked context objects/i });
    await user.click(within(list).getByRole('button', { name: 'Beta notes' }));

    const dialog = screen.getByRole('dialog');
    await waitFor(() => {
      expect(within(dialog).getByRole('heading', { name: 'Beta notes' })).toBeInTheDocument();
    });
  });

  it('tells the user when nothing matches the link search', async () => {
    const user = userEvent.setup();
    const services = createTestServices();
    const source = await capture(services, 'Alpha protocol');
    renderDialog(services, source);

    await user.type(screen.getByLabelText(/link to/i), 'zzznothing');
    expect(await screen.findByText(/no linkable objects match/i)).toBeInTheDocument();
  });

  it('says the search failed rather than pretending nothing matches', async () => {
    const user = userEvent.setup();
    const services = createTestServices();
    const source = await capture(services, 'Alpha protocol');
    const failing = {
      ...services,
      findLinkTargets: new FindLinkTargets({
        retrieval: { retrieve: () => Promise.reject(new Error('store unavailable')) },
      }),
    };
    renderDialog(failing, source);

    await user.type(screen.getByLabelText(/link to/i), 'anything');
    expect(await screen.findByText(/couldn.t search your context/i)).toBeInTheDocument();
  });
});
