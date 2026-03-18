import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import EncryptionStatusPanel from '../../../../src/renderer/src/components/settings/panels/EncryptionStatusPanel';

// Mock useEncryption hook
const mockRefresh = vi.fn();

vi.mock('../../../../src/renderer/src/hooks/useEncryption', () => ({
  useEncryption: () => ({
    encryptionInfo: mockEncryptionInfo,
    isLoading: mockIsLoading,
    error: mockError,
    refresh: mockRefresh,
  }),
}));

let mockEncryptionInfo: any = null;
let mockIsLoading = false;
let mockError: string | null = null;

describe('EncryptionStatusPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEncryptionInfo = null;
    mockIsLoading = false;
    mockError = null;
  });

  it('should show loading skeleton while fetching', () => {
    mockIsLoading = true;

    render(<EncryptionStatusPanel />);

    expect(
      screen.getByTestId('encryption-status-panel-loading')
    ).toBeInTheDocument();
  });

  it('should show error alert when fetch fails', () => {
    mockError = 'Service unavailable';

    render(<EncryptionStatusPanel />);

    expect(
      screen.getByTestId('encryption-status-panel-error')
    ).toBeInTheDocument();
  });

  it('should display encrypted status with green badge', () => {
    mockEncryptionInfo = {
      isEncrypted: true,
      encryptionMethod: 'AES-256 (SQLCipher)',
      cipherVersion: '4.5.6',
      enabledDate: '2026-01-15T10:00:00.000Z',
    };

    render(<EncryptionStatusPanel />);

    expect(
      screen.getByTestId('encryption-status-panel-icon-encrypted')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('encryption-status-panel-badge').textContent
    ).toBe('Encrypted');
    // Green badge should have success class
    expect(
      screen.getByTestId('encryption-status-panel-badge').className
    ).toContain('success');
  });

  it('should display encryption method for encrypted database', () => {
    mockEncryptionInfo = {
      isEncrypted: true,
      encryptionMethod: 'AES-256 (SQLCipher)',
      cipherVersion: '4.5.6',
      enabledDate: '2026-01-15T10:00:00.000Z',
    };

    render(<EncryptionStatusPanel />);

    const methodElement = screen.getByTestId('encryption-status-panel-method');
    expect(methodElement.textContent).toContain('AES-256 (SQLCipher)');
    expect(methodElement.textContent).toContain('(v4.5.6)');
  });

  it('should display enabled date for encrypted database', () => {
    mockEncryptionInfo = {
      isEncrypted: true,
      encryptionMethod: 'AES-256 (SQLCipher)',
      cipherVersion: '4.5.6',
      enabledDate: '2026-01-15T10:00:00.000Z',
    };

    render(<EncryptionStatusPanel />);

    const dateElement = screen.getByTestId('encryption-status-panel-date');
    expect(dateElement.textContent).toBeTruthy();
  });

  it('should display info message for encrypted database', () => {
    mockEncryptionInfo = {
      isEncrypted: true,
      encryptionMethod: 'AES-256 (SQLCipher)',
      cipherVersion: '4.5.6',
      enabledDate: '2026-01-15T10:00:00.000Z',
    };

    render(<EncryptionStatusPanel />);

    expect(
      screen.getByTestId('encryption-status-panel-info')
    ).toBeInTheDocument();
  });

  it('should display warning badge for unencrypted database', () => {
    mockEncryptionInfo = {
      isEncrypted: false,
      encryptionMethod: null,
      cipherVersion: null,
      enabledDate: null,
    };

    render(<EncryptionStatusPanel />);

    expect(
      screen.getByTestId('encryption-status-panel-icon-unencrypted')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('encryption-status-panel-badge').textContent
    ).toBe('Not Encrypted');
    // Warning badge should have warning class
    expect(
      screen.getByTestId('encryption-status-panel-badge').className
    ).toContain('warning');
  });

  it('should display warning message and enable button for unencrypted database', () => {
    mockEncryptionInfo = {
      isEncrypted: false,
      encryptionMethod: null,
      cipherVersion: null,
      enabledDate: null,
    };

    render(<EncryptionStatusPanel />);

    expect(
      screen.getByTestId('encryption-status-panel-warning')
    ).toBeInTheDocument();
    const enableButton = screen.getByTestId(
      'encryption-status-panel-enable-button'
    );
    expect(enableButton).toBeInTheDocument();
    expect(enableButton).toBeDisabled();
  });

  it('should not display method section for unencrypted database', () => {
    mockEncryptionInfo = {
      isEncrypted: false,
      encryptionMethod: null,
      cipherVersion: null,
      enabledDate: null,
    };

    render(<EncryptionStatusPanel />);

    expect(
      screen.queryByTestId('encryption-status-panel-method-section')
    ).not.toBeInTheDocument();
  });

  it('should not display date section when no enabled date', () => {
    mockEncryptionInfo = {
      isEncrypted: true,
      encryptionMethod: 'AES-256 (SQLCipher)',
      cipherVersion: '4.5.6',
      enabledDate: null,
    };

    render(<EncryptionStatusPanel />);

    expect(
      screen.queryByTestId('encryption-status-panel-date-section')
    ).not.toBeInTheDocument();
  });

  it('should call refresh when refresh button is clicked', () => {
    mockEncryptionInfo = {
      isEncrypted: true,
      encryptionMethod: 'AES-256 (SQLCipher)',
      cipherVersion: '4.5.6',
      enabledDate: '2026-01-15T10:00:00.000Z',
    };

    render(<EncryptionStatusPanel />);

    fireEvent.click(
      screen.getByTestId('encryption-status-panel-refresh-button')
    );

    expect(mockRefresh).toHaveBeenCalled();
  });

  it('should accept custom data-testid', () => {
    mockEncryptionInfo = {
      isEncrypted: true,
      encryptionMethod: 'AES-256 (SQLCipher)',
      cipherVersion: '4.5.6',
      enabledDate: '2026-01-15T10:00:00.000Z',
    };

    render(<EncryptionStatusPanel data-testid="custom-encryption" />);

    expect(screen.getByTestId('custom-encryption')).toBeInTheDocument();
  });

  it('should display encryption method without cipher version when not available', () => {
    mockEncryptionInfo = {
      isEncrypted: true,
      encryptionMethod: 'AES-256 (SQLCipher)',
      cipherVersion: null,
      enabledDate: '2026-01-15T10:00:00.000Z',
    };

    render(<EncryptionStatusPanel />);

    const methodElement = screen.getByTestId('encryption-status-panel-method');
    expect(methodElement.textContent).toBe('AES-256 (SQLCipher)');
    expect(methodElement.textContent).not.toContain('(v');
  });
});
