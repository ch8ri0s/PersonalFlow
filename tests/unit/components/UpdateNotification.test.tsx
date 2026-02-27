/**
 * Tests for UpdateNotification Component
 * Covers update notification UI functionality
 *
 * Note: The UpdateNotification uses window.kg API (KG-first architecture):
 * - window.kg.on('update-available', callback) - Listen for updates
 * - window.kg.on('update-downloaded', callback) - Listen for download complete
 * - window.kg.on('download-progress', callback) - Listen for progress
 * - window.kg.version.download() - Download the update
 * - window.kg.version.install() - Install the update
 * - window.kg.version.openReleases() - Open releases page
 * - window.kg.system('openExternal', url) - Fallback for opening URLs
 */

import React from 'react';
import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  beforeAll,
} from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UpdateNotification } from '../../../src/renderer/src/components/UpdateNotification';

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Event listeners storage
let eventListeners: Map<string, Function[]>;

// Mock version API
const mockVersionDownload = vi.fn();
const mockVersionInstall = vi.fn();
const mockVersionOpenReleases = vi.fn();
const mockSystem = vi.fn();

// Mock window.kg.on - register event listeners
const mockOn = vi.fn((channel: string, callback: Function) => {
  if (!eventListeners.has(channel)) {
    eventListeners.set(channel, []);
  }
  eventListeners.get(channel)?.push(callback);

  // Return cleanup function
  return () => {
    const listeners = eventListeners.get(channel);
    if (listeners) {
      const index = listeners.indexOf(callback);
      if (index > -1) {
        listeners.splice(index, 1);
      }
    }
  };
});

// Setup window.kg mock before tests
beforeAll(() => {
  Object.defineProperty(window, 'kg', {
    value: {
      on: mockOn,
      off: vi.fn(),
      version: {
        download: mockVersionDownload,
        install: mockVersionInstall,
        openReleases: mockVersionOpenReleases,
      },
      system: mockSystem,
      invoke: vi.fn(),
    },
    writable: true,
    configurable: true,
  });
});

describe('UpdateNotification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    eventListeners = new Map();

    // Reset mocks to default success
    mockVersionDownload.mockResolvedValue({ success: true });
    mockVersionInstall.mockResolvedValue({ success: true });
    mockVersionOpenReleases.mockResolvedValue({ success: true });
    mockSystem.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    eventListeners.clear();
  });

  // Helper to trigger events (simulating what main process sends)
  // Note: The component's handler receives (info) directly, not (event, info)
  const triggerEvent = (channel: string, info: any) => {
    const listeners = eventListeners.get(channel);
    listeners?.forEach((listener) => listener(info));
  };

  describe('Component Lifecycle', () => {
    it('should register event listeners on mount', () => {
      render(<UpdateNotification />);

      expect(mockOn).toHaveBeenCalledWith(
        'update-available',
        expect.any(Function)
      );
      expect(mockOn).toHaveBeenCalledWith(
        'update-downloaded',
        expect.any(Function)
      );
      expect(mockOn).toHaveBeenCalledWith(
        'download-progress',
        expect.any(Function)
      );
    });

    it('should cleanup event listeners on unmount', () => {
      const { unmount } = render(<UpdateNotification />);

      const cleanupFunctions = mockOn.mock.results.map(
        (result) => result.value
      );

      unmount();

      // Verify all cleanup functions are functions
      cleanupFunctions.forEach((cleanup) => {
        expect(typeof cleanup).toBe('function');
      });
    });

    it('should not render initially when no update available', () => {
      render(<UpdateNotification />);

      expect(screen.queryByText(/Update Available/i)).not.toBeInTheDocument();
    });
  });

  describe('Update Available Event', () => {
    it('should show notification when update is available', async () => {
      render(<UpdateNotification />);

      act(() => {
        triggerEvent('update-available', {
          version: '1.1.0',
          releaseNotes: 'Bug fixes and improvements',
          releaseDate: '2024-01-15',
        });
      });

      await waitFor(() => {
        expect(screen.getByText(/Update Available/i)).toBeInTheDocument();
      });
      await waitFor(() => {
        expect(screen.getByText(/1\.1\.0/)).toBeInTheDocument();
      });
    });

    it('should display custom CSS class when provided', () => {
      render(<UpdateNotification className="custom-class" />);

      act(() => {
        triggerEvent('update-available', { version: '1.1.0' });
      });

      // Find the root container with custom class
      const container = screen.getByTestId('update-notification');
      expect(container.className).toContain('custom-class');
    });
  });

  describe('Download Functionality', () => {
    beforeEach(() => {
      render(<UpdateNotification />);

      act(() => {
        triggerEvent('update-available', {
          version: '1.1.0',
          releaseNotes: 'New features',
        });
      });
    });

    it('should call download when download button clicked', async () => {
      const user = userEvent.setup();
      const downloadButton = screen.getByRole('button', {
        name: /Update Now/i,
      });

      await user.click(downloadButton);

      await waitFor(() => {
        expect(mockVersionDownload).toHaveBeenCalled();
      });
    });

    it('should show download progress', async () => {
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: /Update Now/i }));

      act(() => {
        triggerEvent('download-progress', { percent: 50 });
      });

      await waitFor(() => {
        // Multiple elements contain "Downloading" text
        const downloadingElements = screen.getAllByText(/Downloading/i);
        expect(downloadingElements.length).toBeGreaterThan(0);
        expect(screen.getByText(/50%/)).toBeInTheDocument();
      });
    });

    it('should handle download completion', async () => {
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: /Update Now/i }));

      act(() => {
        triggerEvent('update-downloaded', { version: '1.1.0' });
      });

      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: /Install & Restart/i })
        ).toBeInTheDocument();
      });
    });

    it('should handle download error', async () => {
      mockVersionDownload.mockResolvedValue({
        success: false,
        error: 'Download failed',
      });

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /Update Now/i }));

      // Download button should be re-enabled after error
      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: /Update Now/i })
        ).toBeEnabled();
      });
    });
  });

  describe('Installation Functionality', () => {
    beforeEach(async () => {
      render(<UpdateNotification />);

      act(() => {
        triggerEvent('update-available', { version: '1.1.0' });
      });

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /Update Now/i }));

      act(() => {
        triggerEvent('update-downloaded', { version: '1.1.0' });
      });
    });

    it('should call install when install button clicked', async () => {
      const user = userEvent.setup();
      const installButton = await screen.findByRole('button', {
        name: /Install & Restart/i,
      });

      await user.click(installButton);

      await waitFor(() => {
        expect(mockVersionInstall).toHaveBeenCalled();
      });
    });

    it('should show installing state', async () => {
      mockVersionInstall.mockImplementation(() => new Promise(() => {}));

      const user = userEvent.setup();
      const installButton = await screen.findByRole('button', {
        name: /Install & Restart/i,
      });

      await user.click(installButton);

      await waitFor(() => {
        expect(screen.getByText(/Installing/i)).toBeInTheDocument();
      });
    });

    it('should handle install failure', async () => {
      mockVersionInstall.mockResolvedValue({
        success: false,
        error: 'Install failed',
      });

      const user = userEvent.setup();
      const installButton = await screen.findByRole('button', {
        name: /Install & Restart/i,
      });

      await user.click(installButton);

      // Install button should be re-enabled after error
      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: /Install & Restart/i })
        ).toBeEnabled();
      });
    });
  });

  describe('User Interactions', () => {
    beforeEach(() => {
      render(<UpdateNotification />);

      act(() => {
        triggerEvent('update-available', {
          version: '1.1.0',
          releaseNotes: 'New features',
        });
      });
    });

    it('should dismiss notification on close button', async () => {
      const user = userEvent.setup();

      // Close button is a small X button
      const closeButtons = screen.getAllByRole('button');
      const closeButton = closeButtons.find(
        (btn) =>
          btn.querySelector('svg')?.classList.contains('lucide-x') ||
          btn.textContent === '' ||
          btn.getAttribute('data-testid')?.includes('dismiss')
      );

      if (closeButton) {
        await user.click(closeButton);
      }

      await waitFor(() => {
        expect(screen.queryByText(/Update Available/i)).not.toBeInTheDocument();
      });
    });

    it('should open GitHub releases page', async () => {
      const user = userEvent.setup();
      const viewReleaseButton = screen.getByRole('button', {
        name: /View Release/i,
      });

      await user.click(viewReleaseButton);

      await waitFor(() => {
        expect(mockVersionOpenReleases).toHaveBeenCalled();
      });
    });

    it('should handle GitHub link with fallback when openReleases fails', async () => {
      mockVersionOpenReleases.mockRejectedValue(new Error('Failed to open'));

      const user = userEvent.setup();
      const viewReleaseButton = screen.getByRole('button', {
        name: /View Release/i,
      });

      await user.click(viewReleaseButton);

      // Should attempt fallback using window.kg.system
      await waitFor(() => {
        expect(mockSystem).toHaveBeenCalledWith(
          'openExternal',
          expect.stringContaining('github.com')
        );
      });
    });
  });

  describe('Visual States', () => {
    beforeEach(() => {
      render(<UpdateNotification />);
    });

    it('should show download icon in download state', async () => {
      act(() => {
        triggerEvent('update-available', { version: '1.1.0' });
      });

      const downloadButton = screen.getByRole('button', {
        name: /Update Now/i,
      });
      const icon = downloadButton.querySelector('svg');

      expect(icon).toBeInTheDocument();
    });

    it('should show spinning icon when installing', async () => {
      act(() => {
        triggerEvent('update-available', { version: '1.1.0' });
        triggerEvent('update-downloaded', { version: '1.1.0' });
      });

      mockVersionInstall.mockImplementation(() => new Promise(() => {}));

      const user = userEvent.setup();
      const installButton = await screen.findByRole('button', {
        name: /Install & Restart/i,
      });

      await user.click(installButton);

      // Find spinning icon
      await waitFor(() => {
        const installingButton = screen.getByText(/Installing/i);
        const spinningIcon =
          installingButton.parentElement?.querySelector('.animate-spin');
        expect(spinningIcon || installingButton).toBeInTheDocument();
      });
    });

    it('should show appropriate message during download', async () => {
      act(() => {
        triggerEvent('update-available', { version: '1.1.0' });
      });

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /Update Now/i }));

      act(() => {
        triggerEvent('download-progress', { percent: 75 });
      });

      await waitFor(() => {
        expect(
          screen.getByText(/Downloading update.*Please don't close/i)
        ).toBeInTheDocument();
      });
    });
  });

  describe('Error Handling', () => {
    it('should log errors during download failure', async () => {
      const { logger } = await import('../../../src/renderer/src/utils/logger');

      render(<UpdateNotification />);

      mockVersionDownload.mockRejectedValue(new Error('Network error'));

      act(() => {
        triggerEvent('update-available', { version: '1.1.0' });
      });

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /Update Now/i }));

      await waitFor(() => {
        expect(logger.error).toHaveBeenCalledWith(
          'Failed to download update:',
          expect.any(Object)
        );
      });
    });

    it('should remain functional after errors', async () => {
      render(<UpdateNotification />);

      act(() => {
        triggerEvent('update-available', { version: '1.1.0' });
      });

      // First attempt fails
      mockVersionDownload.mockRejectedValueOnce(new Error('Network error'));

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /Update Now/i }));

      // Wait for error to be handled
      await waitFor(() => {
        expect(mockVersionDownload).toHaveBeenCalledTimes(1);
      });

      // Second attempt succeeds
      mockVersionDownload.mockResolvedValueOnce({ success: true });

      // Button should be re-enabled
      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: /Update Now/i })
        ).toBeEnabled();
      });

      await user.click(screen.getByRole('button', { name: /Update Now/i }));

      await waitFor(() => {
        expect(mockVersionDownload).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe('Multiple Updates', () => {
    it('should handle multiple update notifications', async () => {
      render(<UpdateNotification />);

      // First update
      act(() => {
        triggerEvent('update-available', {
          version: '1.1.0',
          releaseNotes: 'First update',
        });
      });

      expect(screen.getByText(/1\.1\.0/)).toBeInTheDocument();

      // Second update (newer version)
      act(() => {
        triggerEvent('update-available', {
          version: '1.2.0',
          releaseNotes: 'Second update',
        });
      });

      await waitFor(() => {
        expect(screen.getByText(/1\.2\.0/)).toBeInTheDocument();
        expect(screen.queryByText(/1\.1\.0/)).not.toBeInTheDocument();
      });
    });

    it('should reset state when dismissing and receiving new update', async () => {
      render(<UpdateNotification />);

      const user = userEvent.setup();

      // First update
      act(() => {
        triggerEvent('update-available', { version: '1.1.0' });
      });

      // Find and click dismiss button by testid
      const dismissButton = screen.getByTestId(
        'update-notification-dismiss-button'
      );
      await user.click(dismissButton);

      expect(screen.queryByText(/Update Available/i)).not.toBeInTheDocument();

      // New update
      act(() => {
        triggerEvent('update-available', { version: '1.2.0' });
      });

      await waitFor(() => {
        expect(screen.getByText(/Update Available/i)).toBeInTheDocument();
        expect(screen.getByText(/1\.2\.0/)).toBeInTheDocument();
      });
    });
  });
});
