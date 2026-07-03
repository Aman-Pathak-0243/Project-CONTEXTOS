import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CaptureForm } from './CaptureForm';
import { ServicesProvider } from '../services-context';
import { createTestServices } from '@test-support/create-test-services';

function renderForm(onCaptured: (title: string) => void) {
  const services = createTestServices();
  render(
    <ServicesProvider services={services}>
      <CaptureForm onCaptured={onCaptured} />
    </ServicesProvider>,
  );
  return services;
}

describe('CaptureForm', () => {
  it('disables the submit button until a title is entered', async () => {
    const user = userEvent.setup();
    renderForm(vi.fn());
    const button = screen.getByRole('button', { name: /capture/i });
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText(/title/i), 'Something');
    expect(button).toBeEnabled();
  });

  it('captures a Context Object and reports the title on success', async () => {
    const user = userEvent.setup();
    const onCaptured = vi.fn();
    const services = renderForm(onCaptured);

    await user.type(screen.getByLabelText(/title/i), 'My note');
    await user.type(screen.getByLabelText(/content/i), 'the body');
    await user.click(screen.getByRole('button', { name: /capture/i }));

    expect(onCaptured).toHaveBeenCalledWith('My note');
    expect((await services.listRecentContexts.execute()).length).toBe(1);
  });
});
