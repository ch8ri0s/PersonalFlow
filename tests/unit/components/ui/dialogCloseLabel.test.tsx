// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1224: the shadcn `DialogContent` names its corner X from the
 * `common.close` translation unless a dialog passes its own `closeLabel`.
 */

import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import i18n from 'i18next';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../../../src/renderer/src/ui/shadcn/dialog';

function renderDialog(closeLabel?: string) {
  return render(
    <Dialog open>
      <DialogContent closeLabel={closeLabel}>
        <DialogTitle>Title</DialogTitle>
        <DialogDescription>Body</DialogDescription>
      </DialogContent>
    </Dialog>
  );
}

describe('DialogContent close label (DW-1224)', () => {
  afterEach(async () => {
    i18n.removeResourceBundle('fr', 'translation');
    await act(() => i18n.changeLanguage('en'));
  });

  it('names the corner X from common.close by default', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('follows the active language', async () => {
    i18n.addResourceBundle('fr', 'translation', {
      common: { close: 'Fermer' },
    });
    await act(() => i18n.changeLanguage('fr'));
    renderDialog();
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeInTheDocument();
  });

  it('keeps an explicit closeLabel', () => {
    renderDialog('Dismiss import');
    expect(
      screen.getByRole('button', { name: 'Dismiss import' })
    ).toBeInTheDocument();
  });
});
