/**
 * Story 6-3 AC4 — the Settings › Privacy › Data storage entry point for
 * `kg:settings:exportDatabase`. Drives the real section and hook; only the
 * IPC client is mocked (the wire itself is pinned by the IPC contract case).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const { mockExportDatabase, mockGetEncryptionStatus } = vi.hoisted(() => ({
  mockExportDatabase: vi.fn(),
  mockGetEncryptionStatus: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  settingsClient: {
    exportDatabase: mockExportDatabase,
    getEncryptionStatus: mockGetEncryptionStatus,
  },
}));

import { DatabaseBackupSection } from '../../../../src/renderer/src/components/settings/panels/DatabaseBackupSection';
import { DATABASE_EXPORT_CANCELLED } from '../../../../src/shared/databaseExport';

const T = 'data-storage-panel';

function encryption(isEncrypted: boolean | null) {
  if (isEncrypted === null) {
    return { success: false, error: 'unavailable' };
  }
  return {
    success: true,
    data: {
      is_encrypted: isEncrypted,
      encryption_method: isEncrypted ? 'sqlcipher' : null,
      cipher_version: null,
      enabled_date: null,
    },
  };
}

describe('DatabaseBackupSection (Story 6-3 AC4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetEncryptionStatus.mockResolvedValue(encryption(true));
  });

  it('renders the export button and calls exportDatabase on click', async () => {
    mockExportDatabase.mockResolvedValue({
      success: true,
      data: { path: '/Users/me/personalflow-backup.db' },
    });
    render(<DatabaseBackupSection testId={T} />);

    const button = screen.getByTestId(`${T}-backup-button`);
    expect(button).toHaveTextContent('Export Database Backup');
    fireEvent.click(button);

    expect(mockExportDatabase).toHaveBeenCalledTimes(1);
    expect(mockExportDatabase).toHaveBeenCalledWith();
    expect(await screen.findByTestId(`${T}-backup-done`)).toHaveTextContent(
      'Backup saved to /Users/me/personalflow-backup.db'
    );
    expect(screen.queryByTestId(`${T}-backup-error`)).not.toBeInTheDocument();
  });

  it('disables the button while the export runs', async () => {
    let resolve!: (v: unknown) => void;
    mockExportDatabase.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<DatabaseBackupSection testId={T} />);

    fireEvent.click(screen.getByTestId(`${T}-backup-button`));
    await waitFor(() =>
      expect(screen.getByTestId(`${T}-backup-button`)).toBeDisabled()
    );

    resolve({ success: true, data: { path: '/tmp/b.db' } });
    await waitFor(() =>
      expect(screen.getByTestId(`${T}-backup-button`)).not.toBeDisabled()
    );
  });

  it('treats a closed save dialog as a cancel, not a failure', async () => {
    mockExportDatabase.mockResolvedValue({
      success: false,
      error: DATABASE_EXPORT_CANCELLED,
    });
    render(<DatabaseBackupSection testId={T} />);

    fireEvent.click(screen.getByTestId(`${T}-backup-button`));

    await waitFor(() =>
      expect(screen.getByTestId(`${T}-backup-button`)).not.toBeDisabled()
    );
    expect(mockExportDatabase).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(`${T}-backup-error`)).not.toBeInTheDocument();
    expect(screen.queryByTestId(`${T}-backup-done`)).not.toBeInTheDocument();
  });

  it('shows a dismissible error when the export fails', async () => {
    mockExportDatabase.mockResolvedValue({
      success: false,
      error: 'The database is busy. Try again in a moment.',
    });
    render(<DatabaseBackupSection testId={T} />);

    fireEvent.click(screen.getByTestId(`${T}-backup-button`));

    const alert = await screen.findByTestId(`${T}-backup-error`);
    expect(alert).toHaveTextContent(
      'Backup failed. The database is busy. Try again in a moment.'
    );
    fireEvent.click(screen.getByTestId(`${T}-backup-dismiss`));
    expect(screen.queryByTestId(`${T}-backup-error`)).not.toBeInTheDocument();
  });

  it('shows an error when the IPC call throws', async () => {
    mockExportDatabase.mockRejectedValue(new Error('IPC down'));
    render(<DatabaseBackupSection testId={T} />);

    fireEvent.click(screen.getByTestId(`${T}-backup-button`));

    expect(await screen.findByTestId(`${T}-backup-error`)).toHaveTextContent(
      'Backup failed. IPC down'
    );
  });

  it('says the copy stays encrypted when the database is encrypted', async () => {
    render(<DatabaseBackupSection testId={T} />);
    await waitFor(() =>
      expect(screen.getByTestId(`${T}-backup-note`)).toHaveTextContent(
        "stays encrypted with this device's key"
      )
    );
  });

  it('says the copy is not encrypted when the database is not', async () => {
    mockGetEncryptionStatus.mockResolvedValue(encryption(false));
    render(<DatabaseBackupSection testId={T} />);
    await waitFor(() =>
      expect(screen.getByTestId(`${T}-backup-note`)).toHaveTextContent(
        'the copy is not encrypted either'
      )
    );
  });

  it('makes no encryption claim when the status is unknown', async () => {
    mockGetEncryptionStatus.mockResolvedValue(encryption(null));
    render(<DatabaseBackupSection testId={T} />);
    await waitFor(() => expect(mockGetEncryptionStatus).toHaveBeenCalled());
    const note = screen.getByTestId(`${T}-backup-note`);
    expect(note).toHaveTextContent('Saves a copy of your whole database');
    expect(note).not.toHaveTextContent('encrypted');
  });
});
