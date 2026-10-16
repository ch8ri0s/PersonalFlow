// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactModal `focusField` — Story 49.3 (AC4). Uses the real Radix dialog so
 * its open auto-focus runs; FormVariant is stubbed with the tagged inputs the
 * real form renders (`data-focus-field`).
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock(
  '../../../../src/renderer/src/components/ContactModal/variants/FormVariant',
  () => ({
    FormVariant: ({ displayMode }: { displayMode: string }) => (
      <div>
        <h2>Edit</h2>
        <p>Edit contact details</p>
        <div data-testid="form-display-mode">{displayMode}</div>
        <input data-testid="first-name" defaultValue="Ada" />
        <input
          data-testid="email-0"
          data-focus-field="email"
          defaultValue="ada@example.com"
        />
        <input data-testid="email-1" data-focus-field="email" defaultValue="" />
        <input data-testid="phone-0" data-focus-field="phone" defaultValue="" />
        {displayMode === 'full' && (
          <input
            data-testid="linkedin"
            data-focus-field="linkedinUrl"
            defaultValue=""
          />
        )}
      </div>
    ),
  })
);

import { ContactModal } from '../../../../src/renderer/src/components/ContactModal';
import type { ContactModalFocusField } from '../../../../src/renderer/src/components/ContactModal/ContactModal';

function renderModal(focusField?: ContactModalFocusField) {
  return render(
    <ContactModal
      open
      mode="update"
      displayMode="simple"
      contactId="c1"
      onOpenChange={vi.fn()}
      onSubmit={vi.fn()}
      focusField={focusField}
    />
  );
}

describe('ContactModal focusField', () => {
  it('focuses the first empty email input', async () => {
    renderModal('email');

    await waitFor(() => expect(screen.getByTestId('email-1')).toHaveFocus());
  });

  it('focuses the phone input', async () => {
    renderModal('phone');

    await waitFor(() => expect(screen.getByTestId('phone-0')).toHaveFocus());
  });

  it('shows the advanced section and focuses the LinkedIn URL', async () => {
    renderModal('linkedinUrl');

    expect(screen.getByTestId('form-display-mode')).toHaveTextContent('full');
    await waitFor(() => expect(screen.getByTestId('linkedin')).toHaveFocus());
  });

  it('keeps the simple display mode and default focus without focusField', async () => {
    renderModal();

    expect(screen.getByTestId('form-display-mode')).toHaveTextContent('simple');
    await waitFor(() => expect(screen.getByTestId('first-name')).toHaveFocus());
  });
});
