/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { spyOnNavigateClassic } from '../../renderer/components/helpers/shellStore';

const mockNavigate = vi.fn();
// Exits into shell routes go through the store's navigateClassic, so a
// stored Graph mode lands in Classic (Story 86.7).
let mockNavigateClassic: ReturnType<typeof spyOnNavigateClassic>;
const mockCompleteOnboarding = vi.fn().mockResolvedValue(undefined);
const mockUpdateStep = vi.fn();
const mockStartPolling = vi.fn();
const mockStopPolling = vi.fn();

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock('../../../../src/renderer/src/hooks/app/useOnboarding', () => ({
  useOnboarding: () => ({
    isCompleted: false,
    currentStep: 0,
    loading: false,
    completeOnboarding: mockCompleteOnboarding,
    updateStep: mockUpdateStep,
  }),
}));

vi.mock('../../../../src/renderer/src/hooks/app/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

// Default: extension not connected, not polling
let mockExtensionStatus = {
  isServerReady: false,
  isPolling: false,
  error: null as string | null,
  port: 0,
  startPolling: mockStartPolling,
  stopPolling: mockStopPolling,
};

vi.mock(
  '../../../../src/renderer/src/hooks/app/useLinkedInExtensionStatus',
  () => ({
    useLinkedInExtensionStatus: () => mockExtensionStatus,
  })
);

let mockFirstImport = {
  firstContact: null as { name: string; company: string; title: string } | null,
  isWaiting: true,
  hasImported: false,
};

vi.mock(
  '../../../../src/renderer/src/hooks/app/useLinkedInFirstImport',
  () => ({
    useLinkedInFirstImport: () => mockFirstImport,
  })
);

// Mock window.kg for IPC calls
const mockKgInvoke = vi.fn().mockResolvedValue({ success: true });
const mockKgOn = vi.fn().mockReturnValue(() => {});

Object.defineProperty(window, 'kg', {
  value: {
    invoke: mockKgInvoke,
    on: mockKgOn,
  },
  writable: true,
  configurable: true,
});

const { LinkedInOnboarding } =
  await import('../../../../src/renderer/src/pages/onboarding/LinkedInOnboarding');

describe('LinkedInOnboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNavigateClassic = spyOnNavigateClassic();
    mockExtensionStatus = {
      isServerReady: false,
      isPolling: false,
      error: null,
      port: 0,
      startPolling: mockStartPolling,
      stopPolling: mockStopPolling,
    };
    mockFirstImport = {
      firstContact: null,
      isWaiting: true,
      hasImported: false,
    };
    // Reset online status
    Object.defineProperty(navigator, 'onLine', {
      value: true,
      writable: true,
      configurable: true,
    });
  });

  // ── Step 1 (Install) ───────────────────────────────────────────────────────

  describe('Step 1 (Install) — renders by default', () => {
    it('renders install step with title and sideloading instructions', () => {
      render(<LinkedInOnboarding />);

      expect(
        screen.getByTestId('linkedin-onboarding-install')
      ).toBeInTheDocument();
      // Title translation key
      expect(
        screen.getByText('onboarding.linkedin.install.title')
      ).toBeInTheDocument();
      // Three numbered sideload steps
      expect(
        screen.getByText('onboarding.linkedin.install.sideloadStep1')
      ).toBeInTheDocument();
      expect(
        screen.getByText('onboarding.linkedin.install.sideloadStep2')
      ).toBeInTheDocument();
      expect(
        screen.getByText('onboarding.linkedin.install.sideloadStep3')
      ).toBeInTheDocument();
    });

    it('renders "Open Extension Folder" button', () => {
      render(<LinkedInOnboarding />);

      expect(screen.getByTestId('open-extension-folder')).toBeInTheDocument();
    });

    it('renders "Next" button', () => {
      render(<LinkedInOnboarding />);

      expect(
        screen.getByTestId('linkedin-continue-to-connect')
      ).toBeInTheDocument();
    });

    it('renders "already installed" link', () => {
      render(<LinkedInOnboarding />);

      expect(screen.getByTestId('already-installed')).toBeInTheDocument();
    });

    it('clicking "Already installed" calls startPolling', () => {
      render(<LinkedInOnboarding />);

      fireEvent.click(screen.getByTestId('already-installed'));

      expect(mockStartPolling).toHaveBeenCalledTimes(1);
    });

    it('clicking "Open Extension Folder" invokes linkedin:openExtensionFolder IPC', async () => {
      render(<LinkedInOnboarding />);

      fireEvent.click(screen.getByTestId('open-extension-folder'));

      await waitFor(() => {
        expect(mockKgInvoke).toHaveBeenCalledWith(
          'linkedin:openExtensionFolder',
          {}
        );
      });
    });

    it('calls updateStep(1) on mount', () => {
      render(<LinkedInOnboarding />);

      expect(mockUpdateStep).toHaveBeenCalledWith(1);
    });
  });

  // ── Step 2 (Connect) ───────────────────────────────────────────────────────

  describe('Step 2 (Connect) — navigated to by clicking "Already installed" or "Next"', () => {
    it('renders connect step after clicking "Already installed"', () => {
      render(<LinkedInOnboarding />);

      fireEvent.click(screen.getByTestId('already-installed'));

      expect(
        screen.getByTestId('linkedin-onboarding-connect')
      ).toBeInTheDocument();
    });

    it('renders connect step after clicking the "Next" button', () => {
      render(<LinkedInOnboarding />);

      fireEvent.click(screen.getByTestId('linkedin-continue-to-connect'));

      expect(
        screen.getByTestId('linkedin-onboarding-connect')
      ).toBeInTheDocument();
    });

    it('calls startPolling when "Next" button is clicked', () => {
      render(<LinkedInOnboarding />);

      fireEvent.click(screen.getByTestId('linkedin-continue-to-connect'));

      expect(mockStartPolling).toHaveBeenCalledTimes(1);
    });

    it('shows spinner/waiting text when polling is active', () => {
      mockExtensionStatus = {
        ...mockExtensionStatus,
        isPolling: true,
      };

      render(<LinkedInOnboarding />);
      fireEvent.click(screen.getByTestId('already-installed'));

      // The waiting key appears in both an h2 and a p element when polling
      const waitingElements = screen.getAllByText(
        'onboarding.linkedin.connect.waiting'
      );
      expect(waitingElements.length).toBeGreaterThan(0);
    });

    it('auto-advances to capture step when isServerReady is true', async () => {
      mockExtensionStatus = {
        ...mockExtensionStatus,
        isServerReady: true,
      };

      render(<LinkedInOnboarding />);
      fireEvent.click(screen.getByTestId('already-installed'));

      // When isServerReady is true, the auto-advance useEffect fires and the
      // component moves to the 'capture' step. Verify the transition happened.
      await waitFor(() => {
        expect(
          screen.getByTestId('linkedin-onboarding-capture')
        ).toBeInTheDocument();
      });
    });

    it('shows error message and retry button when extensionError is set', () => {
      mockExtensionStatus = {
        ...mockExtensionStatus,
        error: 'onboarding.linkedin.connect.timeout',
      };

      render(<LinkedInOnboarding />);
      fireEvent.click(screen.getByTestId('already-installed'));

      expect(
        screen.getByText('onboarding.linkedin.connect.timeout')
      ).toBeInTheDocument();
      expect(screen.getByTestId('retry-connect')).toBeInTheDocument();
    });

    it('clicking retry button calls startPolling again', () => {
      mockExtensionStatus = {
        ...mockExtensionStatus,
        error: 'onboarding.linkedin.connect.timeout',
      };

      render(<LinkedInOnboarding />);
      fireEvent.click(screen.getByTestId('already-installed'));

      // mockStartPolling was called once by handleAlreadyInstalled
      vi.clearAllMocks();

      fireEvent.click(screen.getByTestId('retry-connect'));

      expect(mockStartPolling).toHaveBeenCalledTimes(1);
    });
  });

  // ── Step 3 (Capture) ──────────────────────────────────────────────────────

  describe('Step 3 (Capture) — when extension is connected', () => {
    /**
     * The component auto-advances from 'connect' to 'capture' when
     * isServerReady becomes true (via useEffect). In tests we can set
     * isServerReady: true before mounting so the effect fires on the
     * initial render, placing the wizard in the 'capture' step.
     * We still must click through to 'connect' first so the local
     * state transitions correctly.
     */
    const renderAtCaptureStep = async () => {
      // Start with extension already ready
      mockExtensionStatus = {
        ...mockExtensionStatus,
        isServerReady: true,
      };

      render(<LinkedInOnboarding />);

      // Click "Next" to move to connect step — auto-advance effect fires
      fireEvent.click(screen.getByTestId('linkedin-continue-to-connect'));

      // Wait for the auto-advance useEffect to move us to 'capture'
      await waitFor(() => {
        expect(
          screen.getByTestId('linkedin-onboarding-capture')
        ).toBeInTheDocument();
      });
    };

    it('renders capture step', async () => {
      await renderAtCaptureStep();

      expect(
        screen.getByTestId('linkedin-onboarding-capture')
      ).toBeInTheDocument();
    });

    it('shows "Open LinkedIn" button before any import', async () => {
      await renderAtCaptureStep();

      expect(screen.getByTestId('open-linkedin')).toBeInTheDocument();
    });

    it('clicking "Open LinkedIn" invokes system:openExternal IPC', async () => {
      await renderAtCaptureStep();

      fireEvent.click(screen.getByTestId('open-linkedin'));

      await waitFor(() => {
        expect(mockKgInvoke).toHaveBeenCalledWith('system:openExternal', {
          url: 'https://www.linkedin.com',
        });
      });
    });

    it('shows success message with contact name when hasImported is true', async () => {
      mockFirstImport = {
        firstContact: {
          name: 'Jane Smith',
          company: 'Acme Corp',
          title: 'CTO',
        },
        isWaiting: false,
        hasImported: true,
      };

      await renderAtCaptureStep();

      // Success message uses translation key with interpolation — mock returns key
      expect(
        screen.getByText('onboarding.linkedin.capture.success')
      ).toBeInTheDocument();
    });

    it('shows contact title and company after successful import', async () => {
      mockFirstImport = {
        firstContact: {
          name: 'Jane Smith',
          company: 'Acme Corp',
          title: 'CTO',
        },
        isWaiting: false,
        hasImported: true,
      };

      await renderAtCaptureStep();

      expect(screen.getByText(/CTO.*Acme Corp/)).toBeInTheDocument();
    });

    it('renders "Continue" button after import', async () => {
      mockFirstImport = {
        firstContact: {
          name: 'Jane Smith',
          company: 'Acme Corp',
          title: 'CTO',
        },
        isWaiting: false,
        hasImported: true,
      };

      await renderAtCaptureStep();

      expect(screen.getByTestId('linkedin-continue')).toBeInTheDocument();
    });

    it('clicking "Continue" navigates to /onboarding/complete without calling completeOnboarding (completion page handles that)', async () => {
      mockFirstImport = {
        firstContact: {
          name: 'Jane Smith',
          company: 'Acme Corp',
          title: 'CTO',
        },
        isWaiting: false,
        hasImported: true,
      };

      await renderAtCaptureStep();

      fireEvent.click(screen.getByTestId('linkedin-continue'));

      expect(mockCompleteOnboarding).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith(
        '/onboarding/complete?path=linkedin'
      );
    });
  });

  // ── Navigation ─────────────────────────────────────────────────────────────

  describe('Navigation', () => {
    it('"Try a different method" navigates to /welcome and stops polling', () => {
      render(<LinkedInOnboarding />);

      // The "Try a different method" link appears on the install step
      const tryDifferentButton = screen.getByText(
        'onboarding.linkedin.tryDifferent'
      );
      fireEvent.click(tryDifferentButton);

      expect(mockStopPolling).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('/welcome');
    });

    it('"Skip for now" calls completeOnboarding, stops polling, and navigates to /dashboard', async () => {
      render(<LinkedInOnboarding />);

      // "Skip for now" only appears on connect and capture steps — advance first
      fireEvent.click(screen.getByTestId('already-installed'));

      const skipButton = screen.getByText('onboarding.linkedin.skipForNow');
      fireEvent.click(skipButton);

      await waitFor(() => {
        expect(mockStopPolling).toHaveBeenCalled();
        expect(mockCompleteOnboarding).toHaveBeenCalled();
        expect(mockNavigateClassic).toHaveBeenCalledWith('/dashboard');
      });
    });

    it('"Skip for now" navigates to /dashboard even if completeOnboarding throws', async () => {
      mockCompleteOnboarding.mockRejectedValueOnce(new Error('Backend error'));

      render(<LinkedInOnboarding />);

      // Advance to connect step where "Skip for now" is available
      fireEvent.click(screen.getByTestId('already-installed'));

      const skipButton = screen.getByText('onboarding.linkedin.skipForNow');
      fireEvent.click(skipButton);

      await waitFor(() => {
        expect(mockNavigateClassic).toHaveBeenCalledWith('/dashboard');
      });
    });

    it('"Try a different method" on connect step navigates to /welcome', () => {
      render(<LinkedInOnboarding />);

      // Advance to connect step
      fireEvent.click(screen.getByTestId('already-installed'));

      // There may be multiple "tryDifferent" text elements in connect step —
      // getAllByText and click the first one visible in connect step
      const tryDifferentButtons = screen.getAllByText(
        'onboarding.linkedin.tryDifferent'
      );
      fireEvent.click(tryDifferentButtons[0]);

      expect(mockNavigate).toHaveBeenCalledWith('/welcome');
      expect(mockStopPolling).toHaveBeenCalled();
    });
  });

  // ── Offline detection ──────────────────────────────────────────────────────

  describe('Offline detection', () => {
    it('renders offline screen when navigator.onLine is false', () => {
      Object.defineProperty(navigator, 'onLine', {
        value: false,
        writable: true,
        configurable: true,
      });

      render(<LinkedInOnboarding />);

      expect(
        screen.getByTestId('linkedin-onboarding-offline')
      ).toBeInTheDocument();
    });

    it('does not render the main wizard when offline', () => {
      Object.defineProperty(navigator, 'onLine', {
        value: false,
        writable: true,
        configurable: true,
      });

      render(<LinkedInOnboarding />);

      expect(
        screen.queryByTestId('linkedin-onboarding')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('linkedin-onboarding-install')
      ).not.toBeInTheDocument();
    });

    it('shows offline title and description when offline', () => {
      Object.defineProperty(navigator, 'onLine', {
        value: false,
        writable: true,
        configurable: true,
      });

      render(<LinkedInOnboarding />);

      expect(
        screen.getByText('onboarding.linkedin.offline.title')
      ).toBeInTheDocument();
      expect(
        screen.getByText('onboarding.linkedin.offline.description')
      ).toBeInTheDocument();
    });

    it('shows "Try a different method" and "Skip for now" buttons on offline screen', () => {
      Object.defineProperty(navigator, 'onLine', {
        value: false,
        writable: true,
        configurable: true,
      });

      render(<LinkedInOnboarding />);

      expect(
        screen.getByText('onboarding.linkedin.tryDifferent')
      ).toBeInTheDocument();
      expect(
        screen.getByText('onboarding.linkedin.skipForNow')
      ).toBeInTheDocument();
    });

    it('transitions to online when the "online" window event fires', async () => {
      Object.defineProperty(navigator, 'onLine', {
        value: false,
        writable: true,
        configurable: true,
      });

      render(<LinkedInOnboarding />);

      expect(
        screen.getByTestId('linkedin-onboarding-offline')
      ).toBeInTheDocument();

      // Simulate coming back online
      Object.defineProperty(navigator, 'onLine', {
        value: true,
        writable: true,
        configurable: true,
      });
      fireEvent(window, new Event('online'));

      await waitFor(() => {
        expect(
          screen.queryByTestId('linkedin-onboarding-offline')
        ).not.toBeInTheDocument();
        expect(screen.getByTestId('linkedin-onboarding')).toBeInTheDocument();
      });
    });

    it('transitions to offline when the "offline" window event fires', async () => {
      render(<LinkedInOnboarding />);

      expect(screen.getByTestId('linkedin-onboarding')).toBeInTheDocument();

      // Simulate going offline
      Object.defineProperty(navigator, 'onLine', {
        value: false,
        writable: true,
        configurable: true,
      });
      fireEvent(window, new Event('offline'));

      await waitFor(() => {
        expect(
          screen.getByTestId('linkedin-onboarding-offline')
        ).toBeInTheDocument();
      });
    });
  });
});
