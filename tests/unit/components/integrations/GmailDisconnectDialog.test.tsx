/**
 * Tests for GmailDisconnectDialog component
 * Story 5.5: Revoke Gmail Access
 *
 * Tests:
 * - Dialog renders with correct content (AC #1, #3)
 * - Shows pending suggestions count (AC #2)
 * - Shows scan-in-progress warning (AC #2)
 * - Cancel button works
 * - Disconnect button triggers onConfirm
 * - Disconnect button disabled while disconnecting
 * - Explains what will be removed vs kept (AC #1, #3)
 */

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GmailDisconnectDialog } from '../../../../src/renderer/src/components/integrations/GmailDisconnect/GmailDisconnectDialog';

describe('GmailDisconnectDialog', () => {
  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    pendingSuggestionsCount: 5,
    isScanning: false,
    disconnecting: false,
    onConfirm: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the dialog when open', () => {
    render(<GmailDisconnectDialog {...defaultProps} />);

    expect(screen.getByTestId('gmail-disconnect-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('gmail-disconnect-title')).toBeInTheDocument();
    expect(screen.getByTestId('gmail-disconnect-description')).toBeInTheDocument();
  });

  it('does not render when closed', () => {
    render(<GmailDisconnectDialog {...defaultProps} open={false} />);

    expect(screen.queryByTestId('gmail-disconnect-dialog')).not.toBeInTheDocument();
  });

  it('displays what will be removed section', () => {
    render(<GmailDisconnectDialog {...defaultProps} />);

    const removedSection = screen.getByTestId('gmail-disconnect-removed-section');
    expect(removedSection).toBeInTheDocument();
    // Should mention authentication and suggestions
    expect(removedSection).toHaveTextContent('willBeRemoved');
    expect(removedSection).toHaveTextContent('gmailAuthentication');
  });

  it('displays pending suggestions count', () => {
    render(<GmailDisconnectDialog {...defaultProps} pendingSuggestionsCount={12} />);

    const suggestionsEl = screen.getByTestId('gmail-disconnect-suggestions-count');
    expect(suggestionsEl).toBeInTheDocument();
    // i18n returns the key; in real render it'd show "12 pending contact suggestion(s)"
    expect(suggestionsEl).toHaveTextContent('pendingSuggestionsCount');
  });

  it('displays what will be kept section', () => {
    render(<GmailDisconnectDialog {...defaultProps} />);

    const keptSection = screen.getByTestId('gmail-disconnect-kept-section');
    expect(keptSection).toBeInTheDocument();
    expect(keptSection).toHaveTextContent('willBeKept');
    expect(keptSection).toHaveTextContent('importedContactsKept');
    expect(keptSection).toHaveTextContent('companyRelationshipsKept');
  });

  it('shows scan-in-progress warning when isScanning is true', () => {
    render(<GmailDisconnectDialog {...defaultProps} isScanning={true} />);

    expect(screen.getByTestId('gmail-disconnect-scan-warning')).toBeInTheDocument();
    expect(screen.getByTestId('gmail-disconnect-scan-warning')).toHaveTextContent(
      'scanInProgressWarning'
    );
  });

  it('does not show scan warning when not scanning', () => {
    render(<GmailDisconnectDialog {...defaultProps} isScanning={false} />);

    expect(screen.queryByTestId('gmail-disconnect-scan-warning')).not.toBeInTheDocument();
  });

  it('calls onConfirm when disconnect button is clicked', () => {
    render(<GmailDisconnectDialog {...defaultProps} />);

    fireEvent.click(screen.getByTestId('gmail-disconnect-confirm'));
    expect(defaultProps.onConfirm).toHaveBeenCalledOnce();
  });

  it('shows "Disconnecting..." text when disconnecting', () => {
    render(<GmailDisconnectDialog {...defaultProps} disconnecting={true} />);

    const confirmButton = screen.getByTestId('gmail-disconnect-confirm');
    expect(confirmButton).toHaveTextContent('disconnecting');
    expect(confirmButton).toBeDisabled();
  });

  it('disables cancel button while disconnecting', () => {
    render(<GmailDisconnectDialog {...defaultProps} disconnecting={true} />);

    const cancelButton = screen.getByTestId('gmail-disconnect-cancel');
    expect(cancelButton).toBeDisabled();
  });

  it('has cancel and disconnect buttons', () => {
    render(<GmailDisconnectDialog {...defaultProps} />);

    expect(screen.getByTestId('gmail-disconnect-cancel')).toBeInTheDocument();
    expect(screen.getByTestId('gmail-disconnect-confirm')).toBeInTheDocument();
  });

  it('shows zero pending suggestions count', () => {
    render(<GmailDisconnectDialog {...defaultProps} pendingSuggestionsCount={0} />);

    const suggestionsEl = screen.getByTestId('gmail-disconnect-suggestions-count');
    expect(suggestionsEl).toBeInTheDocument();
  });
});
