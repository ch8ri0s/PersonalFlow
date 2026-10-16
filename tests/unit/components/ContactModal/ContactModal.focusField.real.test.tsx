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

function renderModal(focusField: ContactModalFocusField) {
  return render(
    <ContactModal
      open
      mode="update"
      displayMode="simple"
      contactId="c1"
      initialData={{ firstName: 'Ada', lastName: 'Lovelace' }}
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

describe('ContactModal focusField with the real form', () => {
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
