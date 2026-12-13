import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import DataStoragePanel, {
  formatFileSize,
} from '../../../../src/renderer/src/components/settings/panels/DataStoragePanel';

// Mock useDataStorage hook
const mockRefresh = vi.fn();
const mockShowInFolder = vi.fn();
const mockCopyPath = vi.fn();
const mockClearActionError = vi.fn();

vi.mock('../../../../src/renderer/src/hooks/useDataStorage', () => ({
  useDataStorage: () => ({
    databaseInfo: mockDatabaseInfo,
    isLoading: mockIsLoading,
    error: mockError,
    actionError: mockActionError,
    clearActionError: mockClearActionError,
    refresh: mockRefresh,
    showInFolder: mockShowInFolder,
    copyPath: mockCopyPath,
  }),
}));

let mockDatabaseInfo: any = null;
let mockIsLoading = false;
let mockError: string | null = null;
let mockActionError: string | null = null;

describe('DataStoragePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDatabaseInfo = null;
    mockIsLoading = false;
    mockError = null;
    mockActionError = null;
  });

  it('offers the database backup export (Story 6-3 AC4)', () => {
    mockDatabaseInfo = {
      databasePath: '/data/personalflow.db',
      fileSizeBytes: 1024,
      lastModified: '2026-12-01T10:00:00Z',
    };

    render(<DataStoragePanel />);

    expect(
      screen.getByTestId('data-storage-panel-backup-button')
    ).toHaveTextContent('Export Database Backup');
  });

  it('should show loading skeleton while fetching', () => {
    mockIsLoading = true;

    render(<DataStoragePanel />);

    expect(
      screen.getByTestId('data-storage-panel-loading')
    ).toBeInTheDocument();
  });

  it('should show error alert when fetch fails', () => {
    mockError = 'Network error';

    render(<DataStoragePanel />);

    expect(screen.getByTestId('data-storage-panel-error')).toBeInTheDocument();
  });

  it('should display database path in monospace', () => {
    mockDatabaseInfo = {
      databasePath:
        '/Users/test/Library/Application Support/PersonalFlow/database.db',
      fileSizeBytes: 52428800,
      lastModified: '2026-02-15T10:00:00.000Z',
    };

    render(<DataStoragePanel />);

    const pathElement = screen.getByTestId('data-storage-panel-path');
    expect(pathElement.textContent).toBe(
      '/Users/test/Library/Application Support/PersonalFlow/database.db'
    );
    expect(pathElement.tagName.toLowerCase()).toBe('code');
  });

  it('should format file size as MB', () => {
    mockDatabaseInfo = {
      databasePath: '/test/db.db',
      fileSizeBytes: 52428800, // 50 MB
      lastModified: '2026-02-15T10:00:00.000Z',
    };

    render(<DataStoragePanel />);

    expect(screen.getByTestId('data-storage-panel-size').textContent).toBe(
      '50.0 MB'
    );
  });

  it('should format file size as GB for large databases', () => {
    mockDatabaseInfo = {
      databasePath: '/test/db.db',
      fileSizeBytes: 2147483648, // 2 GB
      lastModified: '2026-02-15T10:00:00.000Z',
    };

    render(<DataStoragePanel />);

    expect(screen.getByTestId('data-storage-panel-size').textContent).toBe(
      '2.00 GB'
    );
  });

  it('should format file size as KB for small databases', () => {
    mockDatabaseInfo = {
      databasePath: '/test/db.db',
      fileSizeBytes: 512000, // ~500 KB
      lastModified: '2026-02-15T10:00:00.000Z',
    };

    render(<DataStoragePanel />);

    expect(screen.getByTestId('data-storage-panel-size').textContent).toBe(
      '500.0 KB'
    );
  });

  it('should call showInFolder when button is clicked', async () => {
    mockDatabaseInfo = {
      databasePath: '/test/db.db',
      fileSizeBytes: 1024,
      lastModified: '2026-02-15T10:00:00.000Z',
    };

    render(<DataStoragePanel />);

    fireEvent.click(
      screen.getByTestId('data-storage-panel-show-folder-button')
    );

    expect(mockShowInFolder).toHaveBeenCalled();
  });

  it('should copy path to clipboard when copy button is clicked', async () => {
    mockDatabaseInfo = {
      databasePath: '/test/db.db',
      fileSizeBytes: 1024,
      lastModified: '2026-02-15T10:00:00.000Z',
    };
    mockCopyPath.mockResolvedValue(true);

    render(<DataStoragePanel />);

    fireEvent.click(screen.getByTestId('data-storage-panel-copy-button'));

    await waitFor(() => {
      expect(mockCopyPath).toHaveBeenCalled();
    });
  });

  it('should show copied confirmation message after copy', async () => {
    mockDatabaseInfo = {
      databasePath: '/test/db.db',
      fileSizeBytes: 1024,
      lastModified: '2026-02-15T10:00:00.000Z',
    };
    mockCopyPath.mockResolvedValue(true);

    render(<DataStoragePanel />);

    fireEvent.click(screen.getByTestId('data-storage-panel-copy-button'));

    await waitFor(() => {
      expect(
        screen.getByTestId('data-storage-panel-copied-message')
      ).toBeInTheDocument();
    });
  });

  it('should call refresh when refresh button is clicked', () => {
    mockDatabaseInfo = {
      databasePath: '/test/db.db',
      fileSizeBytes: 1024,
      lastModified: '2026-02-15T10:00:00.000Z',
    };

    render(<DataStoragePanel />);

    fireEvent.click(screen.getByTestId('data-storage-panel-refresh-button'));

    expect(mockRefresh).toHaveBeenCalled();
  });

  it('should display last modified date', () => {
    mockDatabaseInfo = {
      databasePath: '/test/db.db',
      fileSizeBytes: 1024,
      lastModified: '2026-02-15T10:00:00.000Z',
    };

    render(<DataStoragePanel />);

    const modifiedElement = screen.getByTestId('data-storage-panel-modified');
    expect(modifiedElement.textContent).toBeTruthy();
  });

  it('should accept custom data-testid', () => {
    mockDatabaseInfo = {
      databasePath: '/test/db.db',
      fileSizeBytes: 1024,
      lastModified: '2026-02-15T10:00:00.000Z',
    };

    render(<DataStoragePanel data-testid="custom-storage" />);

    expect(screen.getByTestId('custom-storage')).toBeInTheDocument();
  });

  it('should show action error inline without hiding database info', () => {
    mockDatabaseInfo = {
      databasePath: '/test/db.db',
      fileSizeBytes: 1024,
      lastModified: '2026-02-15T10:00:00.000Z',
    };
    mockActionError = 'Failed to open folder';

    render(<DataStoragePanel />);

    expect(
      screen.getByTestId('data-storage-panel-action-error')
    ).toBeInTheDocument();
    // Database info should still be visible
    expect(screen.getByTestId('data-storage-panel-path')).toBeInTheDocument();
  });

  it('should dismiss action error when dismiss button is clicked', () => {
    mockDatabaseInfo = {
      databasePath: '/test/db.db',
      fileSizeBytes: 1024,
      lastModified: '2026-02-15T10:00:00.000Z',
    };
    mockActionError = 'Failed to open folder';

    render(<DataStoragePanel />);

    fireEvent.click(
      screen.getByTestId('data-storage-panel-dismiss-action-error')
    );

    expect(mockClearActionError).toHaveBeenCalled();
  });
});

describe('formatFileSize', () => {
  it('should format bytes', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1023)).toBe('1023 B');
  });

  it('should format kilobytes', () => {
    expect(formatFileSize(1024)).toBe('1.0 KB');
    expect(formatFileSize(512000)).toBe('500.0 KB');
  });

  it('should format megabytes', () => {
    expect(formatFileSize(1048576)).toBe('1.0 MB');
    expect(formatFileSize(52428800)).toBe('50.0 MB');
  });

  it('should format gigabytes', () => {
    expect(formatFileSize(1073741824)).toBe('1.00 GB');
    expect(formatFileSize(2147483648)).toBe('2.00 GB');
  });

  it('should handle edge cases safely', () => {
    expect(formatFileSize(-1)).toBe('0 B');
    expect(formatFileSize(NaN)).toBe('0 B');
    expect(formatFileSize(Infinity)).toBe('0 B');
    expect(formatFileSize(-Infinity)).toBe('0 B');
  });
});
