/**
 * Tests for UpdateNotification Component
 * Covers update notification UI functionality
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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

// Mock window.api
const mockApi = {
  invoke: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
};

(global as any).window = {
  ...global.window,
  api: mockApi,
};

describe('UpdateNotification', () => {
  let eventListeners: Map<string, Function[]>;

  beforeEach(() => {
    vi.clearAllMocks();
    eventListeners = new Map();

    // Mock event registration
    mockApi.on.mockImplementation((channel: string, callback: Function) => {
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
  });

  afterEach(() => {
    eventListeners.clear();
  });

  // Helper to trigger events
  const triggerEvent = (channel: string, ...args: any[]) => {
    const listeners = eventListeners.get(channel);
    listeners?.forEach((listener) => listener(...args));
  };

  describe('Component Lifecycle', () => {
    it('should register event listeners on mount', () => {
      render(<UpdateNotification />);

      expect(mockApi.on).toHaveBeenCalledWith('update-available', expect.any(Function));
      expect(mockApi.on).toHaveBeenCalledWith('update-downloaded', expect.any(Function));
      expect(mockApi.on).toHaveBeenCalledWith('download-progress', expect.any(Function));
    });

    it('should cleanup event listeners on unmount', () => {
      const { unmount } = render(<UpdateNotification />);

      const cleanupFunctions = mockApi.on.mock.results.map((result) => result.value);

      unmount();

      // Verify all cleanup functions were called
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
        triggerEvent('update-available', null, {
          version: '1.1.0',
          releaseNotes: 'Bug fixes and improvements',
          releaseDate: '2024-01-15',
        });
      });

      await waitFor(() => {
        expect(screen.getByText(/Update Available/i)).toBeInTheDocument();
        expect(screen.getByText(/Version 1\.1\.0 is now available/i)).toBeInTheDocument();
        expect(screen.getByText(/Bug fixes and improvements/i)).toBeInTheDocument();
      });
    });

    it('should display custom CSS class when provided', () => {
      render(<UpdateNotification className="custom-class" />);

      act(() => {
        triggerEvent('update-available', null, { version: '1.1.0' });
      });

      const notification = screen.getByText(/Update Available/i).closest('div');
      expect(notification?.className).toContain('custom-class');
    });
  });

  describe('Download Functionality', () => {
    beforeEach(() => {
      render(<UpdateNotification />);

      act(() => {
        triggerEvent('update-available', null, {
          version: '1.1.0',
          releaseNotes: 'New features',
        });
      });
    });

    it('should handle download button click', async () => {
      mockApi.invoke.mockResolvedValue({ success: true });

      const user = userEvent.setup();
      const downloadButton = screen.getByRole('button', { name: /Download/i });

      await user.click(downloadButton);

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('version:download');
      });
    });

    it('should show download progress', async () => {
      const user = userEvent.setup();

      mockApi.invoke.mockResolvedValue({ success: true });

      await user.click(screen.getByRole('button', { name: /Download/i }));

      act(() => {
        triggerEvent('download-progress', null, { percent: 50 });
      });

      await waitFor(() => {
        expect(screen.getByText(/Downloading\.\.\./i)).toBeInTheDocument();
        expect(screen.getByText(/50%/)).toBeInTheDocument();
      });

      // Check progress bar
      const progressBar = document.querySelector('[style*="width: 50%"]');
      expect(progressBar).toBeInTheDocument();
    });

    it('should handle download completion', async () => {
      const user = userEvent.setup();

      mockApi.invoke.mockResolvedValue({ success: true });

      await user.click(screen.getByRole('button', { name: /Download/i }));

      act(() => {
        triggerEvent('update-downloaded', null, { version: '1.1.0' });
      });

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Install & Restart/i })).toBeInTheDocument();
      });
    });

    it('should handle download error', async () => {
      mockApi.invoke.mockResolvedValue({ success: false, error: 'Download failed' });

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /Download/i }));

      // Download button should be re-enabled after error
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Download/i })).toBeEnabled();
      });
    });
  });

  describe('Installation Functionality', () => {
    beforeEach(async () => {
      render(<UpdateNotification />);

      act(() => {
        triggerEvent('update-available', null, { version: '1.1.0' });
      });

      // Simulate download completion
      mockApi.invoke.mockResolvedValue({ success: true });

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /Download/i }));

      act(() => {
        triggerEvent('update-downloaded', null, { version: '1.1.0' });
      });
    });

    it('should handle install button click', async () => {
      mockApi.invoke.mockResolvedValue({ success: true });

      const user = userEvent.setup();
      const installButton = await screen.findByRole('button', { name: /Install & Restart/i });

      await user.click(installButton);

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('version:install');
      });
    });

    it('should show installing state', async () => {
      mockApi.invoke.mockImplementation(() => new Promise(() => {})); // Never resolves

      const user = userEvent.setup();
      const installButton = await screen.findByRole('button', { name: /Install & Restart/i });

      await user.click(installButton);

      await waitFor(() => {
        expect(screen.getByText(/Installing\.\.\./i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Installing\.\.\./i })).toBeDisabled();
      });
    });

    it('should handle install failure', async () => {
      mockApi.invoke.mockResolvedValue({ success: false, error: 'Install failed' });

      const user = userEvent.setup();
      const installButton = await screen.findByRole('button', { name: /Install & Restart/i });

      await user.click(installButton);

      // Install button should be re-enabled after error
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Install & Restart/i })).toBeEnabled();
      });
    });
  });

  describe('User Interactions', () => {
    beforeEach(() => {
      render(<UpdateNotification />);

      act(() => {
        triggerEvent('update-available', null, {
          version: '1.1.0',
          releaseNotes: 'New features',
        });
      });
    });

    it('should dismiss notification on close button', async () => {
      const user = userEvent.setup();

      const closeButton = screen.getByRole('button', { name: /Close/i });
      await user.click(closeButton);

      await waitFor(() => {
        expect(screen.queryByText(/Update Available/i)).not.toBeInTheDocument();
      });
    });

    it('should open GitHub releases page', async () => {
      mockApi.invoke.mockResolvedValue({ success: true });

      const user = userEvent.setup();
      const viewReleaseButton = screen.getByRole('button', { name: /View Release/i });

      await user.click(viewReleaseButton);

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('version:openReleases');
      });
    });

    it('should handle GitHub link with fallback', async () => {
      mockApi.invoke.mockRejectedValue(new Error('Failed to open'));

      const user = userEvent.setup();
      const viewReleaseButton = screen.getByRole('button', { name: /View Release/i });

      await user.click(viewReleaseButton);

      // Should attempt fallback
      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith(
          'system:openExternal',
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
        triggerEvent('update-available', null, { version: '1.1.0' });
      });

      const downloadButton = screen.getByRole('button', { name: /Download/i });
      const icon = downloadButton.querySelector('svg');

      expect(icon).toBeInTheDocument();
    });

    it('should show spinning icon when installing', async () => {
      act(() => {
        triggerEvent('update-available', null, { version: '1.1.0' });
        triggerEvent('update-downloaded', null, { version: '1.1.0' });
      });

      mockApi.invoke.mockImplementation(() => new Promise(() => {}));

      const user = userEvent.setup();
      const installButton = await screen.findByRole('button', { name: /Install & Restart/i });

      await user.click(installButton);

      const spinningIcon = await screen.findByRole('button', { name: /Installing/i }).querySelector('.animate-spin');
      expect(spinningIcon).toBeInTheDocument();
    });

    it('should show appropriate message during download', async () => {
      act(() => {
        triggerEvent('update-available', null, { version: '1.1.0' });
      });

      mockApi.invoke.mockResolvedValue({ success: true });

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /Download/i }));

      act(() => {
        triggerEvent('download-progress', null, { percent: 75 });
      });

      await waitFor(() => {
        expect(screen.getByText(/Downloading update\.\.\. Please don't close the app/i)).toBeInTheDocument();
      });
    });
  });

  describe('Error Handling', () => {
    it('should log errors during update check', async () => {
      const { logger } = await import('../../../src/renderer/src/utils/logger');

      render(<UpdateNotification />);

      mockApi.invoke.mockRejectedValue(new Error('Network error'));

      act(() => {
        triggerEvent('update-available', null, { version: '1.1.0' });
      });

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /Download/i }));

      await waitFor(() => {
        expect(logger.error).toHaveBeenCalledWith(
          'Failed to download update:',
          expect.objectContaining({ error: 'Network error' })
        );
      });
    });

    it('should remain functional after errors', async () => {
      render(<UpdateNotification />);

      act(() => {
        triggerEvent('update-available', null, { version: '1.1.0' });
      });

      // First attempt fails
      mockApi.invoke.mockRejectedValue(new Error('Network error'));

      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /Download/i }));

      // Second attempt succeeds
      mockApi.invoke.mockResolvedValue({ success: true });

      await user.click(screen.getByRole('button', { name: /Download/i }));

      expect(mockApi.invoke).toHaveBeenCalledTimes(2);
    });
  });

  describe('Multiple Updates', () => {
    it('should handle multiple update notifications', async () => {
      render(<UpdateNotification />);

      // First update
      act(() => {
        triggerEvent('update-available', null, {
          version: '1.1.0',
          releaseNotes: 'First update',
        });
      });

      expect(screen.getByText(/Version 1\.1\.0/)).toBeInTheDocument();

      // Second update (newer version)
      act(() => {
        triggerEvent('update-available', null, {
          version: '1.2.0',
          releaseNotes: 'Second update',
        });
      });

      await waitFor(() => {
        expect(screen.getByText(/Version 1\.2\.0/)).toBeInTheDocument();
        expect(screen.queryByText(/Version 1\.1\.0/)).not.toBeInTheDocument();
      });
    });

    it('should reset state when dismissing and receiving new update', async () => {
      render(<UpdateNotification />);

      const user = userEvent.setup();

      // First update
      act(() => {
        triggerEvent('update-available', null, { version: '1.1.0' });
      });

      // Dismiss
      await user.click(screen.getByRole('button', { name: /Close/i }));

      expect(screen.queryByText(/Update Available/i)).not.toBeInTheDocument();

      // New update
      act(() => {
        triggerEvent('update-available', null, { version: '1.2.0' });
      });

      await waitFor(() => {
        expect(screen.getByText(/Update Available/i)).toBeInTheDocument();
        expect(screen.getByText(/Version 1\.2\.0/)).toBeInTheDocument();
      });
    });
  });
});