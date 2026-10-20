import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  AppleContactsWelcomeModal,
  type AppleContactsWelcomeModalProps,
} from '../../../../../src/renderer/src/components/settings/panels/AppleContactsWelcomeModal';

// Mock lucide-react icons
vi.mock('lucide-react', () => ({
  X: () => <div data-testid="x-icon" />,
}));

// Mock shadcn dialog
vi.mock('../../../../../src/renderer/src/ui/shadcn/dialog', () => ({
  Dialog: ({ open, onOpenChange, children }: any) =>
    open ? (
      <div data-testid="dialog-root" role="dialog">
        {children}
        <button
          data-testid="dialog-close-trigger"
          onClick={() => onOpenChange(false)}
        >
          Close
        </button>
      </div>
    ) : null,
  DialogContent: ({ children, ...props }: any) => (
    <div {...props}>{children}</div>
  ),
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
  DialogDescription: ({ children, className }: any) => (
    <p className={className}>{children}</p>
  ),
  DialogFooter: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('../../../../../src/renderer/src/ui/shadcn/button', () => ({
  Button: ({ children, onClick, disabled, ...props }: any) => (
    <button onClick={onClick} disabled={disabled} {...props}>
      {children}
    </button>
  ),
}));

vi.mock('../../../../../src/renderer/src/ui/shadcn/progress', () => ({
  Progress: ({ value, className }: any) => (
    <div
      role="progressbar"
      aria-valuenow={value}
      className={className}
      data-testid="progress-bar"
    />
  ),
}));

const defaultProps: AppleContactsWelcomeModalProps = {
  open: true,
  onOpenChange: vi.fn(),
  sampleNames: ['Alice Smith', 'Bob Jones', 'Carol Williams'],
  contactCount: 150,
  onImportComplete: vi.fn(),
  onDismiss: vi.fn(),
};

describe('AppleContactsWelcomeModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (window.kg.invoke as any).mockResolvedValue({ success: true, data: null });
  });

  describe('Preview state', () => {
    it('renders with sample contacts and contact count', () => {
      render(<AppleContactsWelcomeModal {...defaultProps} />);

      // Title rendered with actual English text from i18n setup
      expect(screen.getByText('Import Apple Contacts')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Everything stays on your Mac — no data is sent externally.'
        )
      ).toBeInTheDocument();

      // Sample contacts
      expect(screen.getByText('Alice Smith')).toBeInTheDocument();
      expect(screen.getByText('Bob Jones')).toBeInTheDocument();
      expect(screen.getByText('Carol Williams')).toBeInTheDocument();

      // Initials
      expect(screen.getByText('AS')).toBeInTheDocument();
      expect(screen.getByText('BJ')).toBeInTheDocument();
      expect(screen.getByText('CW')).toBeInTheDocument();

      // Buttons
      expect(screen.getByTestId('welcome-modal-import')).toBeInTheDocument();
      expect(screen.getByTestId('welcome-modal-not-now')).toBeInTheDocument();
    });

    it('shows "and N more" when contactCount > 3', () => {
      render(<AppleContactsWelcomeModal {...defaultProps} />);

      expect(screen.getByText('and 147 more')).toBeInTheDocument();
    });

    it('does NOT show "and N more" when contactCount <= 3', () => {
      render(
        <AppleContactsWelcomeModal
          {...defaultProps}
          contactCount={2}
          sampleNames={['Alice Smith', 'Bob Jones']}
        />
      );

      expect(screen.queryByText(/and \d+ more/)).not.toBeInTheDocument();
    });

    it('shows all contacts without "and N more" when 1-3 contacts', () => {
      render(
        <AppleContactsWelcomeModal
          {...defaultProps}
          contactCount={3}
          sampleNames={['Alice Smith', 'Bob Jones', 'Carol Williams']}
        />
      );

      expect(screen.getByText('Alice Smith')).toBeInTheDocument();
      expect(screen.getByText('Bob Jones')).toBeInTheDocument();
      expect(screen.getByText('Carol Williams')).toBeInTheDocument();
      expect(screen.queryByText(/and \d+ more/)).not.toBeInTheDocument();
    });
  });

  describe('Zero contacts', () => {
    it('shows "No contacts found" and disables import button', () => {
      render(
        <AppleContactsWelcomeModal
          {...defaultProps}
          contactCount={0}
          sampleNames={[]}
        />
      );

      expect(
        screen.getByText('No contacts found in Apple Contacts')
      ).toBeInTheDocument();
      expect(screen.getByTestId('welcome-modal-import')).toBeDisabled();
    });
  });

  describe('Permission blocked', () => {
    it('explains the missing Contacts permission instead of "No contacts found"', () => {
      render(
        <AppleContactsWelcomeModal
          {...defaultProps}
          contactCount={0}
          sampleNames={[]}
          permissionBlocked
        />
      );

      expect(
        screen.getByTestId('welcome-modal-permission-blocked')
      ).toHaveTextContent(/Privacy & Security/);
      expect(
        screen.queryByText('No contacts found in Apple Contacts')
      ).not.toBeInTheDocument();
      expect(screen.getByTestId('welcome-modal-import')).toBeDisabled();
    });

    it('hides the preview even when a stale count is passed', () => {
      render(<AppleContactsWelcomeModal {...defaultProps} permissionBlocked />);

      expect(
        screen.getByTestId('welcome-modal-permission-blocked')
      ).toBeInTheDocument();
      expect(screen.queryByText('Alice Smith')).not.toBeInTheDocument();
      expect(screen.getByTestId('welcome-modal-import')).toBeDisabled();
    });
  });

  describe('Not Now / Dismiss', () => {
    it('saves importDismissed setting and calls onDismiss', async () => {
      render(<AppleContactsWelcomeModal {...defaultProps} />);

      fireEvent.click(screen.getByTestId('welcome-modal-not-now'));

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:update', {
          key: 'macContacts.importDismissed',
          value: true,
        });
      });
      expect(defaultProps.onDismiss).toHaveBeenCalled();
    });

    it('saves importDismissed on Escape/close', async () => {
      render(<AppleContactsWelcomeModal {...defaultProps} />);

      // Simulate dialog close via onOpenChange(false)
      fireEvent.click(screen.getByTestId('dialog-close-trigger'));

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:update', {
          key: 'macContacts.importDismissed',
          value: true,
        });
      });
      expect(defaultProps.onDismiss).toHaveBeenCalled();
    });
  });

  describe('Import flow', () => {
    it('transitions to importing state and then complete', async () => {
      (window.kg.invoke as any).mockImplementation((channel: string) => {
        if (channel === 'macContacts:import') {
          return Promise.resolve({
            success: true,
            data: {
              created: 10,
              updated: 5,
              conflicts: 3,
              errors: 0,
              total_processed: 18,
            },
          });
        }
        return Promise.resolve({ success: true, data: null });
      });

      render(<AppleContactsWelcomeModal {...defaultProps} />);

      // Click import
      fireEvent.click(screen.getByTestId('welcome-modal-import'));

      // Should show progress
      await waitFor(() => {
        expect(screen.getByTestId('progress-bar')).toBeInTheDocument();
      });

      // Should transition to complete
      await waitFor(() => {
        expect(screen.getByText('Import Complete')).toBeInTheDocument();
      });

      // Should show stats
      expect(screen.getByText('10')).toBeInTheDocument(); // created
      expect(screen.getByText('5')).toBeInTheDocument(); // updated
      expect(screen.getByText('3')).toBeInTheDocument(); // conflicts

      // Should save import stats
      expect(window.kg.invoke).toHaveBeenCalledWith('macContacts:import', {
        direction: 'from_apple',
        auto_deduplicate: true,
      });

      // Done button
      expect(screen.getByTestId('welcome-modal-done')).toBeInTheDocument();
    });

    it('calls onImportComplete when Done is clicked', async () => {
      (window.kg.invoke as any).mockImplementation((channel: string) => {
        if (channel === 'macContacts:import') {
          return Promise.resolve({
            success: true,
            data: {
              created: 10,
              updated: 5,
              conflicts: 0,
              errors: 0,
              total_processed: 15,
            },
          });
        }
        return Promise.resolve({ success: true, data: null });
      });

      render(<AppleContactsWelcomeModal {...defaultProps} />);

      fireEvent.click(screen.getByTestId('welcome-modal-import'));

      await waitFor(() => {
        expect(screen.getByTestId('welcome-modal-done')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId('welcome-modal-done'));

      expect(defaultProps.onImportComplete).toHaveBeenCalledWith({
        created: 10,
        updated: 5,
        conflicts: 0,
        errors: 0,
      });
    });

    it('shows error bucket only when errors > 0', async () => {
      (window.kg.invoke as any).mockImplementation((channel: string) => {
        if (channel === 'macContacts:import') {
          return Promise.resolve({
            success: true,
            data: {
              created: 10,
              updated: 5,
              conflicts: 0,
              errors: 2,
              total_processed: 17,
            },
          });
        }
        return Promise.resolve({ success: true, data: null });
      });

      render(<AppleContactsWelcomeModal {...defaultProps} />);
      fireEvent.click(screen.getByTestId('welcome-modal-import'));

      await waitFor(() => {
        expect(screen.getByText('2')).toBeInTheDocument(); // errors
      });
    });

    it('shows duplicates message when conflicts > 0', async () => {
      (window.kg.invoke as any).mockImplementation((channel: string) => {
        if (channel === 'macContacts:import') {
          return Promise.resolve({
            success: true,
            data: {
              created: 10,
              updated: 5,
              conflicts: 3,
              errors: 0,
              total_processed: 18,
            },
          });
        }
        return Promise.resolve({ success: true, data: null });
      });

      render(<AppleContactsWelcomeModal {...defaultProps} />);
      fireEvent.click(screen.getByTestId('welcome-modal-import'));

      await waitFor(() => {
        expect(
          screen.getByText(/3 possible duplicates were flagged/)
        ).toBeInTheDocument();
      });
    });
  });

  describe('Modal visibility', () => {
    it('does not render when open is false', () => {
      render(<AppleContactsWelcomeModal {...defaultProps} open={false} />);

      expect(
        screen.queryByTestId('apple-contacts-welcome-modal')
      ).not.toBeInTheDocument();
    });
  });
});
