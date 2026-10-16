// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactModal `focusField` against the REAL FormVariant — Story 49.3 (AC4).
 * Only IPC is mocked, so the tagged inputs are the ones StreamlinedContactForm
 * and StreamlinedContactAdvanced actually render (`data-focus-field`).
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';

vi.mock('../../../../src/renderer/src/ipc/clients', () => {
  const ipcStub = new Proxy(
    {},
    { get: () => vi.fn().mockResolvedValue({ success: true, data: null }) }
  );
  return new Proxy(
    {},
    {
      get: (_target, prop) => (prop === '__esModule' ? false : ipcStub),
    }
  );
});

import { ContactModal } from '../../../../src/renderer/src/components/ContactModal';
import type { ContactModalFocusField } from '../../../../src/renderer/src/components/ContactModal/ContactModal';

type InitialData = React.ComponentProps<typeof ContactModal>['initialData'];

function renderModal(
  focusField: ContactModalFocusField,
  initialData: InitialData = { firstName: 'Ada', lastName: 'Lovelace' }
) {
  return render(
    <ContactModal
      open
      mode="update"
      displayMode="simple"
      contactId="c1"
      initialData={initialData}
      onOpenChange={vi.fn()}
      onSubmit={vi.fn()}
      focusField={focusField}
    />
  );
}

const tagged = (field: ContactModalFocusField) =>
  document.querySelector<HTMLInputElement>(
    `input[data-focus-field="${field}"]`
  );

const taggedAll = (field: ContactModalFocusField) =>
  Array.from(
    document.querySelectorAll<HTMLInputElement>(
      `input[data-focus-field="${field}"]`
    )
  );

describe('ContactModal focusField with the real form', () => {
  it('focuses the real email input', async () => {
    renderModal('email');

    await waitFor(() => expect(tagged('email')).not.toBeNull());
    await waitFor(() => expect(tagged('email')).toHaveFocus());
  });

  it('focuses the first empty email row, not a filled one', async () => {
    renderModal('email', {
      firstName: 'Ada',
      lastName: 'Lovelace',
      emails: [
        { id: 'e1', value: 'ada@example.com', isPrimary: true, type: 'work' },
        { id: 'e2', value: '', isPrimary: false, type: 'work' },
      ],
    });

    await waitFor(() => expect(taggedAll('email')).toHaveLength(2));
    await waitFor(() => expect(taggedAll('email')[1]).toHaveFocus());
    expect(taggedAll('email')[0]).toHaveValue('ada@example.com');
  });

  it('focuses the real phone input', async () => {
    renderModal('phone');

    await waitFor(() => expect(tagged('phone')).not.toBeNull());
    await waitFor(() => expect(tagged('phone')).toHaveFocus());
  });

  it('shows the advanced section and focuses the real LinkedIn URL input', async () => {
    renderModal('linkedinUrl');

    await waitFor(() => expect(tagged('linkedinUrl')).not.toBeNull());
    await waitFor(() => expect(tagged('linkedinUrl')).toHaveFocus());
  });
});
