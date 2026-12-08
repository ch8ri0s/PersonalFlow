// @vitest-environment happy-dom
/**
 * ContactDeleteDialog — rendered with real cascade-impact data.
 *
 * pages/ContactDetail.test.tsx always mocks useContactDelete with
 * `cascadeImpact: null`, so the cascade section (counts, loading, error) was
 * never rendered. These tests drive the dialog directly with each state.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ContactDeleteDialog,
  type ContactDeleteDialogProps,
} from '../../../../src/renderer/src/components/ContactDetail/ContactDeleteDialog';

const TRANSLATIONS: Record<string, string> = {
  'contacts.deleteContact': 'Delete Contact',
  'contacts.loadingDeleteImpact': 'Checking linked data…',
  'contacts.cascadeImpactUnavailable': 'Linked data count unavailable',
  'contacts.deleteImpact': 'This will also remove:',
  'contacts.undoAvailable': 'You can undo this for a short time.',
  'common.cancel': 'Cancel',
  'common.delete': 'Delete',
  'common.deleting': 'Deleting…',
};

/** Interpolating translator so the counts and the name are observable. */
const t = (key: string, options?: Record<string, unknown>): string => {
  if (key === 'contacts.deleteModalMessage') {
    return `Delete ${String(options?.name)}?`;
  }
  if (key === 'contacts.relationCount') {
    return `${String(options?.count)} relations`;
  }
  if (key === 'contacts.observationCount') {
    return `${String(options?.count)} observations`;
  }
  return TRANSLATIONS[key] ?? key;
};

function renderDialog(overrides: Partial<ContactDeleteDialogProps> = {}) {
  const props: ContactDeleteDialogProps = {
    open: true,
    onOpenChange: vi.fn(),
    contactName: 'Ada Lovelace',
    isDeleting: false,
    isLoadingCascadeImpact: false,
    cascadeImpactError: false,
    cascadeImpact: null,
    onConfirm: vi.fn(),
    t,
    ...overrides,
  };
  render(<ContactDeleteDialog {...props} />);
  return props;
}

describe('ContactDeleteDialog', () => {
  describe('content', () => {
    it('shows the contact name in the confirmation copy', () => {
      renderDialog();
      expect(screen.getByTestId('contact-delete-dialog')).toBeInTheDocument();
      expect(screen.getByText('Delete Ada Lovelace?')).toBeInTheDocument();
      expect(
        screen.getByText('You can undo this for a short time.')
      ).toBeInTheDocument();
    });

    it('renders nothing when closed', () => {
      renderDialog({ open: false });
      expect(
        screen.queryByTestId('contact-delete-dialog')
      ).not.toBeInTheDocument();
    });
  });

  describe('cascade impact', () => {
    it('lists relation and observation counts when both are non-zero', () => {
      renderDialog({
        cascadeImpact: { relationCount: 3, observationCount: 5 },
      });
      expect(screen.getByText('This will also remove:')).toBeInTheDocument();
      expect(screen.getByText('3 relations')).toBeInTheDocument();
      expect(screen.getByText('5 observations')).toBeInTheDocument();
      expect(screen.getByTestId('contact-delete-confirm')).toBeEnabled();
    });

    it('omits the observation line when only relations exist', () => {
      renderDialog({
        cascadeImpact: { relationCount: 2, observationCount: 0 },
      });
      expect(screen.getByText('2 relations')).toBeInTheDocument();
      expect(screen.queryByText(/observations/)).not.toBeInTheDocument();
    });

    it('omits the relation line when only observations exist', () => {
      renderDialog({
        cascadeImpact: { relationCount: 0, observationCount: 4 },
      });
      expect(screen.getByText('4 observations')).toBeInTheDocument();
      expect(screen.queryByText(/relations/)).not.toBeInTheDocument();
    });

    it('renders no impact block when both counts are zero', () => {
      renderDialog({
        cascadeImpact: { relationCount: 0, observationCount: 0 },
      });
      expect(
        screen.queryByText('This will also remove:')
      ).not.toBeInTheDocument();
    });

    it('renders no impact block while impact is still null', () => {
      renderDialog({ cascadeImpact: null });
      expect(
        screen.queryByText('This will also remove:')
      ).not.toBeInTheDocument();
    });
  });

  describe('loading state', () => {
    it('shows the loading indicator and disables confirm', () => {
      renderDialog({ isLoadingCascadeImpact: true });
      expect(screen.getByText('Checking linked data…')).toBeInTheDocument();
      expect(screen.getByTestId('contact-delete-confirm')).toBeDisabled();
      // Cancel stays available while the impact loads.
      expect(screen.getByTestId('contact-delete-cancel')).toBeEnabled();
    });

    it('loading wins over stale impact data', () => {
      renderDialog({
        isLoadingCascadeImpact: true,
        cascadeImpact: { relationCount: 9, observationCount: 9 },
      });
      expect(screen.getByText('Checking linked data…')).toBeInTheDocument();
      expect(screen.queryByText('9 relations')).not.toBeInTheDocument();
    });
  });

  describe('error state', () => {
    it('shows the unavailable message but keeps confirm enabled', () => {
      renderDialog({ cascadeImpactError: true });
      expect(
        screen.getByText('Linked data count unavailable')
      ).toBeInTheDocument();
      // A failed impact lookup must not trap the user in the dialog.
      expect(screen.getByTestId('contact-delete-confirm')).toBeEnabled();
    });

    it('error wins over stale impact data', () => {
      renderDialog({
        cascadeImpactError: true,
        cascadeImpact: { relationCount: 1, observationCount: 1 },
      });
      expect(
        screen.getByText('Linked data count unavailable')
      ).toBeInTheDocument();
      expect(screen.queryByText('1 relations')).not.toBeInTheDocument();
    });
  });

  describe('deleting state', () => {
    it('disables both buttons and swaps the label while deleting', () => {
      renderDialog({ isDeleting: true });
      expect(screen.getByTestId('contact-delete-confirm')).toBeDisabled();
      expect(screen.getByTestId('contact-delete-cancel')).toBeDisabled();
      expect(screen.getByText('Deleting…')).toBeInTheDocument();
      expect(screen.queryByText('Delete')).not.toBeInTheDocument();
    });
  });

  describe('cancel vs confirm', () => {
    it('confirm calls onConfirm exactly once', async () => {
      const user = userEvent.setup();
      const props = renderDialog();
      await user.click(screen.getByTestId('contact-delete-confirm'));
      expect(props.onConfirm).toHaveBeenCalledTimes(1);
    });

    it('cancel closes the dialog without confirming', async () => {
      const user = userEvent.setup();
      const props = renderDialog();
      await user.click(screen.getByTestId('contact-delete-cancel'));
      expect(props.onConfirm).not.toHaveBeenCalled();
      expect(props.onOpenChange).toHaveBeenCalledWith(false);
    });

    it('Escape closes without confirming', async () => {
      const user = userEvent.setup();
      const props = renderDialog();
      await user.keyboard('{Escape}');
      expect(props.onConfirm).not.toHaveBeenCalled();
      expect(props.onOpenChange).toHaveBeenCalledWith(false);
    });

    it('a disabled confirm (loading) cannot be activated', async () => {
      const user = userEvent.setup();
      const props = renderDialog({ isLoadingCascadeImpact: true });
      await user.click(screen.getByTestId('contact-delete-confirm'));
      expect(props.onConfirm).not.toHaveBeenCalled();
    });
  });
});
