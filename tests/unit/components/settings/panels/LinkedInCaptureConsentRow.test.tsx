// SPDX-License-Identifier: EUPL-1.2
/**
 * In-app opt-in row for LinkedIn Chrome-extension contact capture.
 *
 * Load-bearing: the row must render CLOSED until the backend reports an
 * explicit grant, and granting must go through the disclosure dialog — the
 * consent record has to correspond to something the user actually saw.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
// Matcher TYPES (toBeInTheDocument/...): tsconfig excludes tests/**, so the
// global augmentation never reaches this file's program — same per-file
// import every other component test uses.
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LinkedInCaptureConsentRow from '../../../../../src/renderer/src/components/settings/panels/LinkedInCaptureConsentRow';

vi.mock('lucide-react', () => ({
  Loader2: (props: any) => <div data-testid="loader-icon" {...props} />,
  ShieldCheck: (props: any) => <div data-testid="shield-check" {...props} />,
  ShieldOff: (props: any) => <div data-testid="shield-off" {...props} />,
}));

// Pass-through UI primitives so the test drives the row without Radix
// portals/focus-trap machinery (mirrors LinkedInDmaCard.test.tsx).
vi.mock('../../../../../src/renderer/src/ui', () => ({
  Badge: ({ children, ...props }: any) => <span {...props}>{children}</span>,
  Button: ({ children, onClick, disabled, ...props }: any) => (
    <button onClick={onClick} disabled={disabled} {...props}>
      {children}
    </button>
  ),
  Dialog: ({ open, children }: any) =>
    open ? <div data-testid="dialog-root">{children}</div> : null,
  DialogContent: ({ children, ...props }: any) => (
    <div {...props}>{children}</div>
  ),
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <div>{children}</div>,
  DialogDescription: ({ children }: any) => (
    <div data-testid="dialog-description">{children}</div>
  ),
  DialogFooter: ({ children }: any) => <div>{children}</div>,
}));

// Return the raw key so assertions target stable literals rather than copy.
vi.mock('../../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    tCommon: (key: string) => key,
    tSettings: (key: string) => key,
  }),
}));

vi.mock('../../../../../src/renderer/src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

let stored: { granted: boolean; granted_at: string | null };
const setConsentCalls: Array<{ granted: boolean }> = [];
let getShouldThrow = false;
let setShouldFail = false;

const mockInvoke = vi.fn(async (channel: string, params?: any) => {
  switch (channel) {
    case 'linkedin:getExtensionCaptureConsent':
      if (getShouldThrow) throw new Error('ipc down');
      return { success: true, data: stored };
    case 'linkedin:setExtensionCaptureConsent':
      setConsentCalls.push(params);
      if (setShouldFail) return { success: false, error: 'nope' };
      stored = {
        granted: params.granted,
        granted_at: params.granted ? '2026-07-01T00:00:00Z' : null,
      };
      return { success: true, data: stored };
    default:
      throw new Error(`unexpected channel ${channel}`);
  }
});

beforeEach(() => {
  vi.clearAllMocks();
  setConsentCalls.length = 0;
  getShouldThrow = false;
  setShouldFail = false;
  stored = { granted: false, granted_at: null };
  (globalThis as any).kg = { invoke: mockInvoke };
});

describe('LinkedInCaptureConsentRow', () => {
  it('renders CLOSED when no consent is stored', async () => {
    render(<LinkedInCaptureConsentRow />);

    await waitFor(() =>
      expect(
        screen.getByTestId('linkedin-capture-consent-badge')
      ).toHaveTextContent('linkedinExtension.consentNotAllowed')
    );
    expect(
      screen.getByTestId('linkedin-capture-consent-status')
    ).toHaveTextContent('linkedinExtension.consentBlockedHint');
    expect(
      screen.getByTestId('linkedin-capture-consent-allow')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('linkedin-capture-consent-revoke')
    ).not.toBeInTheDocument();
  });

  it('renders OPEN when the backend reports a grant', async () => {
    stored = { granted: true, granted_at: '2026-07-01T00:00:00Z' };
    render(<LinkedInCaptureConsentRow />);

    await waitFor(() =>
      expect(
        screen.getByTestId('linkedin-capture-consent-badge')
      ).toHaveTextContent('linkedinExtension.consentAllowed')
    );
    expect(
      screen.getByTestId('linkedin-capture-consent-revoke')
    ).toBeInTheDocument();
  });

  it('fails CLOSED when the consent read throws', async () => {
    getShouldThrow = true;
    render(<LinkedInCaptureConsentRow />);

    await waitFor(() =>
      expect(
        screen.getByTestId('linkedin-capture-consent-badge')
      ).toHaveTextContent('linkedinExtension.consentNotAllowed')
    );
  });

  it('never grants on mount — reading is not consenting', async () => {
    render(<LinkedInCaptureConsentRow />);

    await waitFor(() => expect(mockInvoke).toHaveBeenCalled());
    expect(mockInvoke).not.toHaveBeenCalledWith(
      'linkedin:setExtensionCaptureConsent',
      expect.anything()
    );
    expect(setConsentCalls).toHaveLength(0);
  });

  it('opening the dialog alone does not grant anything', async () => {
    render(<LinkedInCaptureConsentRow />);
    await waitFor(() => screen.getByTestId('linkedin-capture-consent-allow'));

    fireEvent.click(screen.getByTestId('linkedin-capture-consent-allow'));

    expect(
      screen.getByTestId('linkedin-capture-consent-dialog')
    ).toBeInTheDocument();
    expect(setConsentCalls).toHaveLength(0);
  });

  it('discloses exactly what the extension reads before granting', async () => {
    render(<LinkedInCaptureConsentRow />);
    await waitFor(() => screen.getByTestId('linkedin-capture-consent-allow'));
    fireEvent.click(screen.getByTestId('linkedin-capture-consent-allow'));

    const dialog = screen.getByTestId('linkedin-capture-consent-dialog');
    for (const key of [
      'consentReadsName',
      'consentReadsHeadline',
      'consentReadsJobTitle',
      'consentReadsCompany',
      'consentReadsLocation',
      'consentReadsPhoto',
      'consentReadsContactInfo',
    ]) {
      expect(dialog).toHaveTextContent(`linkedinExtension.${key}`);
    }
    // A11y: the dialog carries a description, not just a title.
    expect(screen.getByTestId('dialog-description')).toHaveTextContent(
      'linkedinExtension.consentDisclosureIntro'
    );
  });

  it('cancelling the dialog grants nothing', async () => {
    render(<LinkedInCaptureConsentRow />);
    await waitFor(() => screen.getByTestId('linkedin-capture-consent-allow'));
    fireEvent.click(screen.getByTestId('linkedin-capture-consent-allow'));
    fireEvent.click(screen.getByTestId('linkedin-capture-consent-cancel'));

    expect(setConsentCalls).toHaveLength(0);
    expect(
      screen.queryByTestId('linkedin-capture-consent-dialog')
    ).not.toBeInTheDocument();
  });

  it('confirming the dialog grants and flips the row to allowed', async () => {
    render(<LinkedInCaptureConsentRow />);
    await waitFor(() => screen.getByTestId('linkedin-capture-consent-allow'));
    fireEvent.click(screen.getByTestId('linkedin-capture-consent-allow'));
    fireEvent.click(screen.getByTestId('linkedin-capture-consent-confirm'));

    await waitFor(() =>
      expect(
        screen.getByTestId('linkedin-capture-consent-badge')
      ).toHaveTextContent('linkedinExtension.consentAllowed')
    );
    expect(setConsentCalls).toEqual([{ granted: true }]);
  });

  it('revoking re-closes the row without any dialog', async () => {
    stored = { granted: true, granted_at: '2026-07-01T00:00:00Z' };
    render(<LinkedInCaptureConsentRow />);
    await waitFor(() => screen.getByTestId('linkedin-capture-consent-revoke'));

    fireEvent.click(screen.getByTestId('linkedin-capture-consent-revoke'));

    await waitFor(() =>
      expect(
        screen.getByTestId('linkedin-capture-consent-badge')
      ).toHaveTextContent('linkedinExtension.consentNotAllowed')
    );
    expect(setConsentCalls).toEqual([{ granted: false }]);
  });

  it('surfaces an error and stays closed when the grant fails', async () => {
    setShouldFail = true;
    render(<LinkedInCaptureConsentRow />);
    await waitFor(() => screen.getByTestId('linkedin-capture-consent-allow'));
    fireEvent.click(screen.getByTestId('linkedin-capture-consent-allow'));
    fireEvent.click(screen.getByTestId('linkedin-capture-consent-confirm'));

    await waitFor(() =>
      expect(
        screen.getByTestId('linkedin-capture-consent-error')
      ).toHaveTextContent('linkedinExtension.consentError')
    );
    expect(
      screen.getByTestId('linkedin-capture-consent-badge')
    ).toHaveTextContent('linkedinExtension.consentNotAllowed');
  });

  it('gives the icon-only-free action buttons accessible names', async () => {
    render(<LinkedInCaptureConsentRow />);
    await waitFor(() => screen.getByTestId('linkedin-capture-consent-allow'));

    expect(
      screen.getByTestId('linkedin-capture-consent-allow')
    ).toHaveAttribute('aria-label', 'linkedinExtension.consentAllow');
  });
});
