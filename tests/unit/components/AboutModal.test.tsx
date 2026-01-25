/**
 * Tests for AboutModal Component
 * Covers version checking UI functionality
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AboutModal } from '../../../src/renderer/src/components/AboutModal';

// Mock fetch for GitHub API calls
global.fetch = vi.fn();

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

// Preserve getComputedStyle when extending window
const originalGetComputedStyle = window.getComputedStyle;
(global as any).window = {
  ...global.window,
  api: mockApi,
  getComputedStyle:
    originalGetComputedStyle ||
    vi.fn().mockReturnValue({
      getPropertyValue: vi.fn().mockReturnValue(''),
    }),
};

describe('AboutModal', () => {
  const mockOnOpenChange = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('Component Rendering', () => {
    it('should render modal when open', () => {
      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      expect(screen.getByText(/About PersonalFlow CRM/i)).toBeInTheDocument();
    });

    it('should not render modal when closed', () => {
      render(<AboutModal open={false} onOpenChange={mockOnOpenChange} />);

      expect(
        screen.queryByText(/About PersonalFlow CRM/i)
      ).not.toBeInTheDocument();
    });

    it('should load app info on mount', async () => {
      mockApi.invoke.mockResolvedValue({
        success: true,
        data: {
          version: '1.0.0',
          isDev: false,
          platform: 'darwin',
          electronVersion: '22.0.0',
          nodeVersion: '18.0.0',
        },
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('system:getAppInfo');
      });
    });
  });

  describe('Version Checking', () => {
    beforeEach(() => {
      mockApi.invoke.mockImplementation((channel) => {
        if (channel === 'system:getAppInfo') {
          return Promise.resolve({
            success: true,
            data: {
              version: '1.0.0',
              isDev: false,
              platform: 'darwin',
            },
          });
        }
        if (channel === 'version:check') {
          return Promise.resolve({
            success: true,
            data: {
              current: '1.0.0',
              latest: '1.1.0',
              updateAvailable: true,
              releaseDate: '2024-01-15',
              releaseNotes: 'Bug fixes and improvements',
              downloadUrl: 'https://github.com/ch8ri0s/PersonalFlow/releases',
            },
          });
        }
        return Promise.resolve({ success: false });
      });
    });

    it('should check for updates on mount', async () => {
      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('version:check');
      });
    });

    it('should display update available status', async () => {
      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.getByText(/Update available/i)).toBeInTheDocument();
        expect(screen.getByText(/1\.1\.0/)).toBeInTheDocument();
      });
    });

    it('should display up-to-date status when no update', async () => {
      mockApi.invoke.mockImplementation((channel) => {
        if (channel === 'version:check') {
          return Promise.resolve({
            success: true,
            data: {
              current: '1.0.0',
              latest: '1.0.0',
              updateAvailable: false,
            },
          });
        }
        return Promise.resolve({ success: true, data: {} });
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.getByText(/You're up to date/i)).toBeInTheDocument();
      });
    });

    it('should handle version check errors gracefully', async () => {
      mockApi.invoke.mockImplementation((channel) => {
        if (channel === 'version:check') {
          return Promise.resolve({
            success: false,
            error: 'Network error',
          });
        }
        return Promise.resolve({ success: true, data: {} });
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.queryByText(/Error checking/i)).toBeInTheDocument();
      });
    });
  });

  describe('Rate Limiting', () => {
    it('should enforce rate limiting on check button', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      mockApi.invoke.mockResolvedValue({
        success: true,
        data: {
          current: '1.0.0',
          latest: '1.0.0',
          updateAvailable: false,
        },
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: /Check for Updates/i })
        ).toBeInTheDocument();
      });

      const checkButton = screen.getByRole('button', {
        name: /Check for Updates/i,
      });

      // First click should work
      await user.click(checkButton);

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('version:check');
      });

      const callCount = mockApi.invoke.mock.calls.length;

      // Second immediate click should be rate limited
      await user.click(checkButton);
      expect(mockApi.invoke).toHaveBeenCalledTimes(callCount); // No additional call

      // After 60 seconds, should work again
      act(() => {
        vi.advanceTimersByTime(60 * 1000);
      });

      await user.click(checkButton);
      expect(mockApi.invoke.mock.calls.length).toBeGreaterThan(callCount);
    });
  });

  describe('GitHub API Fallback', () => {
    it('should fall back to GitHub API when version check fails', async () => {
      mockApi.invoke.mockImplementation((channel) => {
        if (channel === 'version:check') {
          return Promise.resolve({ success: false });
        }
        return Promise.resolve({ success: true, data: {} });
      });

      (global.fetch as any).mockResolvedValue({
        ok: true,
        json: async () => ({
          tag_name: 'v1.1.0',
          name: 'Version 1.1.0',
          body: 'Release notes',
          published_at: '2024-01-15',
          html_url: 'https://github.com/ch8ri0s/PersonalFlow/releases',
          assets: [],
        }),
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          'https://api.github.com/repos/ch8ri0s/PersonalFlow/releases/latest'
        );
      });
    });

    it('should handle GitHub API rate limiting', async () => {
      mockApi.invoke.mockResolvedValue({ success: false });

      (global.fetch as any).mockResolvedValue({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.getByText(/You're up to date/i)).toBeInTheDocument();
      });
    });

    it('should handle GitHub API 404 (private repo)', async () => {
      mockApi.invoke.mockResolvedValue({ success: false });

      (global.fetch as any).mockResolvedValue({
        ok: false,
        status: 404,
        statusText: 'Not Found',
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.getByText(/You're up to date/i)).toBeInTheDocument();
      });
    });
  });

  describe('System Information Display', () => {
    it('should display system information', async () => {
      mockApi.invoke.mockResolvedValue({
        success: true,
        data: {
          version: '1.0.0',
          isDev: false,
          platform: 'darwin',
          electronVersion: '22.0.0',
          nodeVersion: '18.0.0',
        },
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.getByText(/Version: 1\.0\.0/i)).toBeInTheDocument();
        expect(screen.getByText(/Platform: darwin/i)).toBeInTheDocument();
        expect(screen.getByText(/Electron: 22\.0\.0/i)).toBeInTheDocument();
        expect(screen.getByText(/Node: 18\.0\.0/i)).toBeInTheDocument();
      });
    });

    it('should show fallback values on error', async () => {
      mockApi.invoke.mockRejectedValue(new Error('Failed to load'));

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.getByText(/Version: Unknown/i)).toBeInTheDocument();
      });
    });
  });

  describe('User Interactions', () => {
    it('should handle download button click', async () => {
      mockApi.invoke.mockImplementation((channel) => {
        if (channel === 'version:check') {
          return Promise.resolve({
            success: true,
            data: {
              updateAvailable: true,
              latest: '1.1.0',
            },
          });
        }
        if (channel === 'version:download') {
          return Promise.resolve({ success: true });
        }
        return Promise.resolve({ success: true, data: {} });
      });

      const user = userEvent.setup();

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: /Download Update/i })
        ).toBeInTheDocument();
      });

      await user.click(
        screen.getByRole('button', { name: /Download Update/i })
      );

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('version:download');
      });
    });

    it('should handle view release notes link', async () => {
      mockApi.invoke.mockImplementation((channel) => {
        if (channel === 'version:check') {
          return Promise.resolve({
            success: true,
            data: {
              updateAvailable: true,
              downloadUrl: 'https://github.com/releases',
            },
          });
        }
        if (channel === 'version:openReleases') {
          return Promise.resolve({ success: true });
        }
        return Promise.resolve({ success: true, data: {} });
      });

      const user = userEvent.setup();

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.getByText(/View Release Notes/i)).toBeInTheDocument();
      });

      await user.click(screen.getByText(/View Release Notes/i));

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('version:openReleases');
      });
    });

    it('should close modal on close button click', async () => {
      const user = userEvent.setup();

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      const closeButton = screen.getByRole('button', { name: /Close/i });
      await user.click(closeButton);

      await waitFor(() => {
        expect(mockOnOpenChange).toHaveBeenCalledWith(false);
      });
    });
  });

  describe('Loading States', () => {
    it('should show loading state while checking', async () => {
      mockApi.invoke.mockImplementation(() => new Promise(() => {})); // Never resolves

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      expect(screen.getByText(/Checking for updates/i)).toBeInTheDocument();
    });

    it('should disable check button while checking', async () => {
      mockApi.invoke.mockImplementation(() => new Promise(() => {}));

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      const checkButton = screen.getByRole('button', { name: /Check/i });
      expect(checkButton).toBeDisabled();
    });
  });

  describe('Development Mode Behavior', () => {
    it('should show dev mode indicator', async () => {
      mockApi.invoke.mockResolvedValue({
        success: true,
        data: {
          version: '1.0.0',
          isDev: true,
        },
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.getByText(/Development Mode/i)).toBeInTheDocument();
      });
    });

    it('should suppress errors in dev mode', async () => {
      mockApi.invoke.mockImplementation((channel) => {
        if (channel === 'system:getAppInfo') {
          return Promise.resolve({
            success: true,
            data: { isDev: true },
          });
        }
        if (channel === 'version:check') {
          return Promise.reject(new Error('Network error'));
        }
        return Promise.resolve({ success: false });
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.getByText(/You're up to date/i)).toBeInTheDocument();
      });
    });
  });
});
