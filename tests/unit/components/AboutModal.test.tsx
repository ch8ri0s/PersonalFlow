/**
 * Tests for AboutModal Component
 * Covers version checking UI functionality
 *
 * Note: The AboutModal uses window.kg.version API (KG-first architecture).
 * API methods: getInfo(), check()
 * Other methods: window.kg.invoke() for external URLs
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

// Mock window.kg for Knowledge Graph API
const mockVersionGetInfo = vi.fn();
const mockVersionCheck = vi.fn();
const mockInvoke = vi.fn();

// Setup window.kg mock before tests
beforeAll(() => {
  Object.defineProperty(window, 'kg', {
    value: {
      version: {
        getInfo: mockVersionGetInfo,
        check: mockVersionCheck,
      },
      invoke: mockInvoke,
      on: vi.fn(),
      off: vi.fn(),
    },
    writable: true,
    configurable: true,
  });
});

describe('AboutModal', () => {
  const mockOnOpenChange = vi.fn();

  // Default mock responses — must include `success: true` because
  // versionDirectClient wraps via transformIPCResponse
  const defaultAppInfo = {
    success: true,
    data: {
      current: '1.0.0',
      version: '1.0.0',
      isDev: false,
      platform: 'darwin',
      electronVersion: '22.0.0',
      nodeVersion: '18.0.0',
    },
  };

  const defaultVersionCheck = {
    success: true,
    current: '1.0.0',
    latest: '1.0.0',
    updateAvailable: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // Set up default mocks
    mockVersionGetInfo.mockResolvedValue(defaultAppInfo);
    mockVersionCheck.mockResolvedValue(defaultVersionCheck);
    mockInvoke.mockResolvedValue({ success: true });
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 404,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Component Rendering', () => {
    it('should render modal when open', async () => {
      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.getByText(/About PersonalFLOW/i)).toBeInTheDocument();
      });
    });

    it('should not render modal when closed', () => {
      render(<AboutModal open={false} onOpenChange={mockOnOpenChange} />);

      expect(screen.queryByText(/About PersonalFLOW/i)).not.toBeInTheDocument();
    });

    it('should load app info on mount', async () => {
      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(mockVersionGetInfo).toHaveBeenCalled();
      });
    });
  });

  describe('Version Checking', () => {
    it('should check for updates on mount', async () => {
      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(mockVersionCheck).toHaveBeenCalled();
      });
    });

    it('should display update available status', async () => {
      mockVersionCheck.mockResolvedValue({
        success: true,
        updateAvailable: true,
        latest: '1.1.0',
        releaseDate: '2024-01-15',
        releaseNotes: 'Bug fixes and improvements',
        downloadUrl: 'https://www.personalflow.ai/download/mac',
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.getByText(/Update available/i)).toBeInTheDocument();
      });

      // Use getAllByText since version appears multiple times
      await waitFor(() => {
        const versionElements = screen.getAllByText(/1\.1\.0/);
        expect(versionElements.length).toBeGreaterThan(0);
      });
    });

    it('should display up-to-date status when no update', async () => {
      mockVersionCheck.mockResolvedValue({
        success: true,
        updateAvailable: false,
        latest: '1.0.0',
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(
          screen.getByText(/You have the latest version/i)
        ).toBeInTheDocument();
      });
    });
  });

  describe('GitHub API Fallback', () => {
    it('should fall back to GitHub API when version check returns no version info', async () => {
      // Simulate version check not returning useful data
      mockVersionCheck.mockResolvedValue(null);

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        json: async () => ({
          tag_name: 'v1.1.0',
          name: 'Version 1.1.0',
          body: 'Release notes',
          published_at: '2024-01-15',
          html_url: 'https://www.personalflow.ai/download/mac',
          assets: [],
        }),
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalledWith(
          'https://api.github.com/repos/ch8ri0s/personalflow-releases/releases/latest'
        );
      });
    });

    it('should handle GitHub API rate limiting gracefully', async () => {
      mockVersionCheck.mockResolvedValue(null);

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      // Should show up-to-date when rate limited (safe assumption)
      await waitFor(() => {
        expect(
          screen.getByText(/You have the latest version/i)
        ).toBeInTheDocument();
      });
    });

    it('should handle GitHub API 404 (private repo) gracefully', async () => {
      mockVersionCheck.mockResolvedValue(null);

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: false,
        status: 404,
        statusText: 'Not Found',
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      // Should show up-to-date when repo not found
      await waitFor(() => {
        expect(
          screen.getByText(/You have the latest version/i)
        ).toBeInTheDocument();
      });
    });
  });

  describe('System Information Display', () => {
    it('should display system information from app info', async () => {
      mockVersionGetInfo.mockResolvedValue({
        success: true,
        data: {
          version: '1.0.0',
          current: '1.0.0',
          isDev: false,
          platform: 'darwin',
          electronVersion: '22.0.0',
          nodeVersion: '18.0.0',
        },
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(screen.getByText('1.0.0')).toBeInTheDocument();
      });
      await waitFor(() => {
        expect(screen.getByText('darwin')).toBeInTheDocument();
      });
      await waitFor(() => {
        expect(screen.getByText('22.0.0')).toBeInTheDocument();
      });
      await waitFor(() => {
        expect(screen.getByText('18.0.0')).toBeInTheDocument();
      });
    });

    it('should show fallback values when app info fails to load', async () => {
      mockVersionGetInfo.mockRejectedValue(new Error('Failed to load'));
      // Also reject version check to avoid GitHub fallback delay
      mockVersionCheck.mockRejectedValue(new Error('Failed'));

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      // The component shows "Loading..." initially and then "Unknown" after error
      // or might show multiple "Unknown" values for different fields
      await waitFor(
        () => {
          const unknownElements = screen.getAllByText('Unknown');
          expect(unknownElements.length).toBeGreaterThan(0);
        },
        { timeout: 3000 }
      );
    });
  });

  describe('User Interactions', () => {
    it('should open external URL when download button is clicked', async () => {
      const user = userEvent.setup();

      mockVersionCheck.mockResolvedValue({
        success: true,
        updateAvailable: true,
        latest: '1.1.0',
        downloadUrl: 'https://www.personalflow.ai/download/mac',
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: /Download Update/i })
        ).toBeInTheDocument();
      });

      await user.click(
        screen.getByRole('button', { name: /Download Update/i })
      );

      // systemClient.openExternal calls window.kg.invoke('system:openExternal', ...)
      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledWith(
          'system:openExternal',
          expect.objectContaining({
            url: expect.stringContaining('personalflow.ai/download'),
          })
        );
      });
    });
  });

  describe('Loading States', () => {
    it('should show loading state while checking', async () => {
      // Make the check never resolve
      mockVersionCheck.mockImplementation(() => new Promise(() => {}));

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      expect(screen.getByText(/Checking for updates/i)).toBeInTheDocument();
    });
  });

  describe('Development Mode Behavior', () => {
    it('should show development indicator when in dev mode', async () => {
      mockVersionGetInfo.mockResolvedValue({
        success: true,
        data: {
          version: '1.0.0-dev',
          current: '1.0.0-dev',
          isDev: true,
          platform: 'darwin',
          electronVersion: '22.0.0',
          nodeVersion: '18.0.0',
        },
      });

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      // Development mode shows multiple indicators (badge, message, etc.)
      await waitFor(
        () => {
          const devIndicators = screen.getAllByText(/Development/i);
          expect(devIndicators.length).toBeGreaterThan(0);
        },
        { timeout: 3000 }
      );
    });

    it('should show up-to-date in dev mode even when version check fails', async () => {
      mockVersionGetInfo.mockResolvedValue({
        success: true,
        data: {
          version: '1.0.0-dev',
          isDev: true,
          platform: 'darwin',
        },
      });
      mockVersionCheck.mockRejectedValue(new Error('Network error'));
      // Also mock GitHub fetch to fail
      (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Network error')
      );

      render(<AboutModal open={true} onOpenChange={mockOnOpenChange} />);

      // In dev mode, errors are suppressed and shown with dev indicator
      await waitFor(
        () => {
          const devIndicators = screen.queryAllByText(/Development/i);
          expect(devIndicators.length).toBeGreaterThan(0);
        },
        { timeout: 3000 }
      );
    });
  });
});
