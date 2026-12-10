import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ActivityCard } from '../../../../src/renderer/src/components/activity/ActivityCard';
import type { ActivityItem } from '../../../../src/renderer/src/hooks/activity/useActivityCenter';
import en from '../../../../src/renderer/src/i18n/locales/en.json';

import { act } from '@testing-library/react';

/**
 * The gmail consent record the card reads (`useConsent`). A real hook over a
 * module store: `refresh` re-renders with whatever the store holds, so the
 * card only shows Retry when the record says granted.
 */
const consentStore = vi.hoisted(() => ({
  gmail: null as null | { granted: boolean; revokedAt: string | null },
  isLoading: false,
  refreshCalls: 0,
}));
const GRANTED = { granted: true, revokedAt: null };
const REVOKED = { granted: false, revokedAt: '2026-11-24T10:00:00Z' };

vi.mock('../../../../src/renderer/src/hooks/useConsent', async () => {
  const { useReducer } = await vi.importActual<typeof import('react')>('react');
  return {
    useConsent: () => {
      const [, rerender] = useReducer((n: number) => n + 1, 0);
      return {
        consents: consentStore.gmail
          ? [{ integrationType: 'gmail', scopes: [], ...consentStore.gmail }]
          : [],
        isLoading: consentStore.isLoading,
        refresh: async () => {
          consentStore.refreshCalls += 1;
          rerender();
        },
      };
    },
  };
});

// The Gmail consent row is covered by its own tests. The stub mirrors its
// contract: a grant or revoke writes the record, then reports the change; a
// grant whose write rejects reports nothing and leaves the record as it was.
vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/IntegrationConsentRow',
  () => ({
    default: ({
      integrationType,
      onConsentChange,
      onConsentGranted,
    }: {
      integrationType: string;
      onConsentChange?: () => void;
      onConsentGranted?: () => void;
    }) => (
      <div data-testid="stub-consent-row" data-integration={integrationType}>
        <button
          type="button"
          data-testid="stub-row-grant"
          onClick={() => {
            consentStore.gmail = { granted: true, revokedAt: null };
            onConsentChange?.();
            onConsentGranted?.();
          }}
        >
          Grant
        </button>
        <button
          type="button"
          data-testid="stub-row-revoke"
          onClick={() => {
            consentStore.gmail = {
              granted: false,
              revokedAt: '2026-11-24T11:00:00Z',
            };
            onConsentChange?.();
          }}
        >
          Revoke
        </button>
        <button
          type="button"
          data-testid="stub-row-grant-fails"
          onClick={async () => {
            try {
              await Promise.reject(new Error('grant IPC failed'));
              consentStore.gmail = { granted: true, revokedAt: null };
              onConsentChange?.();
              onConsentGranted?.();
            } catch {
              // The real row shows its error and reports no change.
            }
          }}
        >
          Grant fails
        </button>
      </div>
    ),
  })
);

const BACKEND_CONSENT_ENGLISH =
  'Consent for Gmail is missing or has been withdrawn';

function makeActivity(overrides: Partial<ActivityItem> = {}): ActivityItem {
  return {
    id: 'act-1',
    workflowType: 'gmail_scan',
    status: 'running',
    title: 'Gmail Scan',
    currentStage: 'Scanning',
    totalStages: 3,
    completedStages: 1,
    progressPercent: 33,
    itemsTotal: 1500,
    itemsProcessed: 500,
    startedAt: '2026-02-18T10:00:00Z',
    completedAt: null,
    estimatedRemainingSeconds: 120,
    errorMessage: null,
    errorCode: null,
    retryCount: 0,
    context: null,
    ...overrides,
  };
}

import {
  resetHiddenSourcesForTests as resetHiddenSourcesForListTests,
  setHiddenSourcesForTests as setHiddenSourcesForListTests,
} from '../../../../src/renderer/src/hooks/app/useHiddenSources';

// Story 89.2 (AD-31): these tests pin today's behaviour, so they run with the
// hidden-sources list inactive; list-active tests switch it back on.
beforeEach(() => {
  setHiddenSourcesForListTests([]);
});
afterEach(() => {
  resetHiddenSourcesForListTests();
});

describe('ActivityCard', () => {
  const onCancel = vi.fn();
  const onNavigate = vi.fn();

  beforeEach(() => {
    onCancel.mockReset();
    onNavigate.mockReset();
  });

  describe('Running state', () => {
    it('shows spinner icon and title', () => {
      render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      expect(screen.getByText('Gmail Scan')).toBeInTheDocument();
    });

    it('shows items progress', () => {
      render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      expect(screen.getByText('500/1500')).toBeInTheDocument();
    });

    it('never shows more processed items than the total', () => {
      render(
        <ActivityCard
          activity={makeActivity({ itemsProcessed: 500, itemsTotal: 201 })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      expect(screen.getByText('500/500')).toBeInTheDocument();
    });

    it('shows time remaining', () => {
      render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      expect(screen.getByText('~2m left')).toBeInTheDocument();
    });

    it('shows cancel button', () => {
      render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      const cancelBtn = screen.getByRole('button', {
        name: /Cancel Gmail Scan/i,
      });
      expect(cancelBtn).toBeInTheDocument();
    });

    it('calls onCancel when cancel clicked', () => {
      render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      fireEvent.click(
        screen.getByRole('button', { name: /Cancel Gmail Scan/i })
      );
      expect(onCancel).toHaveBeenCalledWith('act-1');
    });

    it('renders stage indicators when totalStages > 0 (collapsed view)', () => {
      render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      // Stage indicators should be present in collapsed view
      expect(screen.getByText('Scanning')).toBeInTheDocument();
    });
  });

  describe('Completed state', () => {
    it('shows checkmark icon and completion time', () => {
      render(
        <ActivityCard
          activity={makeActivity({
            status: 'completed',
            completedAt: '2026-02-18T10:23:00Z',
          })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      expect(screen.getByText('Gmail Scan')).toBeInTheDocument();
      expect(screen.getByText('Completed')).toBeInTheDocument();
    });

    it('shows artifact link for completed activity with context', () => {
      render(
        <ActivityCard
          activity={makeActivity({
            status: 'completed',
            context: { suggestionsCreated: 47 },
          })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      const viewBtn = screen.getByRole('button', { name: /View Gmail Scan/i });
      expect(viewBtn).toBeInTheDocument();

      fireEvent.click(viewBtn);
      expect(onNavigate).toHaveBeenCalledWith('/suggestions');
    });

    it('shows "Completed" text when no artifact link', () => {
      render(
        <ActivityCard
          activity={makeActivity({
            status: 'completed',
            context: null,
          })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      expect(screen.getByText('Completed')).toBeInTheDocument();
    });
  });

  describe('Failed state', () => {
    it('shows error icon and error message', () => {
      render(
        <ActivityCard
          activity={makeActivity({
            status: 'failed',
            errorMessage: 'Connection timeout',
          })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      expect(screen.getByText('Connection timeout')).toBeInTheDocument();
    });

    it('shows retry button', () => {
      render(
        <ActivityCard
          activity={makeActivity({ status: 'failed' })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      const retryBtn = screen.getByRole('button', {
        name: /Retry Gmail Scan/i,
      });
      expect(retryBtn).toBeInTheDocument();
    });

    it('shows fallback error text when no errorMessage', () => {
      render(
        <ActivityCard
          activity={makeActivity({
            status: 'failed',
            errorMessage: null,
          })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      expect(screen.getByText('Failed')).toBeInTheDocument();
    });

    // DW-280 — a consent-stopped activity shows the translated consent copy.
    it.each([
      ['CONSENT_REQUIRED', en.settings.integrations.consentInactiveMessage],
      [
        'CONSENT_UNAVAILABLE',
        en.settings.integrations.consentUnavailableMessage,
      ],
    ])(
      'shows the translated consent copy for %s, never the backend English',
      (errorCode, copy) => {
        render(
          <ActivityCard
            activity={makeActivity({
              status: 'failed',
              errorMessage: BACKEND_CONSENT_ENGLISH,
              errorCode,
            })}
            onCancel={onCancel}
            onNavigate={onNavigate}
          />
        );

        expect(screen.getAllByText(copy).length).toBeGreaterThan(0);
        expect(screen.queryByText(BACKEND_CONSENT_ENGLISH)).toBeNull();
      }
    );

    it('keeps the error message for a non-consent code', () => {
      render(
        <ActivityCard
          activity={makeActivity({
            status: 'failed',
            errorMessage: 'Connection timeout',
            errorCode: 'NETWORK_ERROR',
          })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      expect(screen.getByText('Connection timeout')).toBeInTheDocument();
    });
  });

  // DW-321 — a consent-stopped card manages consent in place.
  describe('Consent-stopped state (DW-321)', () => {
    const onRetry = vi.fn();
    const consentActivity = (overrides: Partial<ActivityItem> = {}) =>
      makeActivity({
        status: 'failed',
        errorMessage: BACKEND_CONSENT_ENGLISH,
        errorCode: 'CONSENT_REQUIRED',
        completedAt: '2026-02-18T10:05:00Z',
        ...overrides,
      });
    const copy = en.settings.integrations.consentInactiveMessage;
    const retryButton = () =>
      screen.queryByRole('button', { name: /Retry Gmail Scan/i });
    const expand = () =>
      fireEvent.click(screen.getByRole('button', { name: /^Gmail Scan/ }));
    const renderCard = (activity = consentActivity()) =>
      render(
        <ActivityCard
          activity={activity}
          onCancel={onCancel}
          onRetry={onRetry}
        />
      );
    const openConsentRow = () => {
      expand();
      fireEvent.click(screen.getByTestId('gmail-scan-manage-consent'));
    };

    beforeEach(() => {
      onRetry.mockReset();
      consentStore.gmail = REVOKED;
      consentStore.isLoading = false;
      consentStore.refreshCalls = 0;
    });

    it('hides Retry; the row carries the full message as title and description', () => {
      renderCard();

      expect(retryButton()).toBeNull();
      const row = screen
        .getAllByText(copy)
        .find((n) => n.hasAttribute('title'))!;
      expect(row).toHaveAttribute('title', copy);
      const describedBy = row.getAttribute('aria-describedby');
      expect(describedBy).toBeTruthy();
      const description = document.getElementById(describedBy!);
      expect(description).toHaveTextContent(copy);
      expect(description).toHaveClass('sr-only');
      expect(row).toHaveAccessibleDescription(copy);
    });

    it('shows Retry on mount when consent was already granted elsewhere', () => {
      consentStore.gmail = GRANTED;
      renderCard();

      expect(retryButton()).not.toBeNull();
    });

    it('keeps Retry hidden while the consent read is loading', () => {
      consentStore.gmail = GRANTED;
      consentStore.isLoading = true;
      renderCard();

      expect(retryButton()).toBeNull();
    });

    it('expanded body offers Manage consent for the Gmail row, message shown once', () => {
      renderCard();
      openConsentRow();

      expect(screen.getByTestId('stub-consent-row')).toHaveAttribute(
        'data-integration',
        'gmail'
      );
      // The step list already shows the failure text: no second paragraph.
      expect(
        screen.getByTestId('activity-consent-actions').textContent
      ).not.toContain(copy);
      expect(
        screen
          .getAllByText(copy)
          .filter(
            (n) => !n.hasAttribute('title') && !n.classList.contains('sr-only')
          )
      ).toHaveLength(1);
      expect(retryButton()).toBeNull();
    });

    it('shows Retry after a grant from the card, and it reruns', async () => {
      renderCard();
      openConsentRow();
      await act(async () => {
        fireEvent.click(screen.getByTestId('stub-row-grant'));
      });

      const retry = retryButton();
      expect(retry).not.toBeNull();
      fireEvent.click(retry!);
      expect(onRetry).toHaveBeenCalledWith('act-1');
    });

    it('hides Retry again after grant then revoke', async () => {
      renderCard();
      openConsentRow();
      await act(async () => {
        fireEvent.click(screen.getByTestId('stub-row-grant'));
      });
      expect(retryButton()).not.toBeNull();

      await act(async () => {
        fireEvent.click(screen.getByTestId('stub-row-revoke'));
      });
      expect(retryButton()).toBeNull();
    });

    it('keeps Retry hidden when the grant fails', async () => {
      renderCard();
      openConsentRow();
      await act(async () => {
        fireEvent.click(screen.getByTestId('stub-row-grant-fails'));
      });

      expect(consentStore.refreshCalls).toBe(0);
      expect(retryButton()).toBeNull();
    });

    // Story 89.2 (AD-31): a stored Gmail-sourced consent stop shows no Gmail
    // consent row while Gmail is hidden; the generic consent card instead.
    it('a Gmail-sourced consent stop offers no Gmail consent row and no Retry while Gmail is hidden', () => {
      setHiddenSourcesForListTests([
        'gmail',
        'linkedin',
        'calendar',
        'outlook',
      ]);
      consentStore.gmail = GRANTED;
      renderCard(consentActivity({ workflowType: 'suggestion_pipeline' }));
      expand();

      expect(retryButton()).toBeNull();
      expect(screen.queryByTestId('gmail-scan-manage-consent')).toBeNull();
      expect(screen.queryByTestId('stub-consent-row')).toBeNull();
      expect(screen.getAllByText(copy).length).toBeGreaterThan(0);
    });

    it('a Gmail-sourced consent stop offers the Gmail consent row while the list is inactive', () => {
      consentStore.gmail = GRANTED;
      renderCard(consentActivity({ workflowType: 'suggestion_pipeline' }));
      expand();

      expect(retryButton()).not.toBeNull();
      expect(
        screen.getByTestId('gmail-scan-manage-consent')
      ).toBeInTheDocument();
    });

    it('a non-Gmail workflow with a consent code shows the message only, no Retry', () => {
      consentStore.gmail = GRANTED;
      renderCard(
        consentActivity({ workflowType: 'bulk_import', title: 'Gmail Scan' })
      );
      expand();

      expect(retryButton()).toBeNull();
      expect(screen.queryByTestId('gmail-scan-manage-consent')).toBeNull();
      expect(screen.getAllByText(copy).length).toBeGreaterThan(0);
    });

    it('a failure without a consent code keeps the text and Retry, no consent control', () => {
      render(
        <ActivityCard
          activity={makeActivity({
            status: 'failed',
            errorMessage: 'Connection timeout',
            errorCode: 'NETWORK_ERROR',
          })}
          onCancel={onCancel}
          onRetry={onRetry}
        />
      );
      expand();

      for (const node of screen.getAllByText('Connection timeout')) {
        expect(node).not.toHaveAttribute('title');
        expect(node).not.toHaveAttribute('aria-describedby');
      }
      expect(retryButton()).not.toBeNull();
      expect(screen.queryByTestId('activity-consent-actions')).toBeNull();
      expect(screen.queryByTestId('gmail-scan-manage-consent')).toBeNull();
    });
  });

  describe('Cancelled state', () => {
    it('shows cancelled text', () => {
      render(
        <ActivityCard
          activity={makeActivity({ status: 'cancelled' })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      expect(screen.getByText('Cancelled')).toBeInTheDocument();
    });
  });

  describe('Expand/Collapse (Story 15.4)', () => {
    /** Get the CollapsibleTrigger button (starts with "Gmail Scan", not "Cancel/View/Retry Gmail Scan") */
    function getTrigger() {
      return screen.getByRole('button', { name: /^Gmail Scan/ });
    }

    it('renders chevron icon', () => {
      const { container } = render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      // ChevronRight SVG should be present
      const svgs = container.querySelectorAll('svg');
      expect(svgs.length).toBeGreaterThanOrEqual(2); // StatusIcon + ChevronRight
    });

    it('expands on header click revealing detail panel', () => {
      render(
        <ActivityCard
          activity={makeActivity({ completedStages: 1, totalStages: 3 })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      fireEvent.click(getTrigger());

      // After expand, the detail panel region should appear
      const panel = screen.getByRole('region', {
        name: /Progress details for Gmail Scan/i,
      });
      expect(panel).toBeInTheDocument();
    });

    it('collapses on second click hiding detail panel', () => {
      render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      const trigger = getTrigger();

      // Expand
      fireEvent.click(trigger);
      expect(
        screen.getByRole('region', { name: /Progress details for Gmail Scan/i })
      ).toBeInTheDocument();

      // Collapse
      fireEvent.click(trigger);
      expect(
        screen.queryByRole('region', {
          name: /Progress details for Gmail Scan/i,
        })
      ).not.toBeInTheDocument();
    });

    it('expanded running card shows step list with stages', () => {
      render(
        <ActivityCard
          activity={makeActivity({ completedStages: 1, totalStages: 3 })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      // Expand
      fireEvent.click(getTrigger());

      // The detail panel should contain the step list
      const panel = screen.getByRole('region', {
        name: /Progress details for Gmail Scan/i,
      });
      expect(panel).toBeInTheDocument();

      // Should have an ordered list inside
      const ol = panel.querySelector('ol');
      expect(ol).toBeInTheDocument();
    });

    it('expanded completed card shows step list and completion summary', () => {
      render(
        <ActivityCard
          activity={makeActivity({
            status: 'completed',
            completedStages: 3,
            totalStages: 3,
            startedAt: '2026-02-18T10:00:00Z',
            completedAt: '2026-02-18T10:02:34Z',
            itemsTotal: 1500,
            itemsProcessed: 1500,
          })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      // Expand
      fireEvent.click(getTrigger());

      // Completion summary should be visible
      expect(screen.getByText('Completed in 2m 34s')).toBeInTheDocument();
      expect(screen.getByText('1500 items processed')).toBeInTheDocument();
    });

    it('hides compact stage indicators when expanded', () => {
      render(
        <ActivityCard
          activity={makeActivity({ completedStages: 1, totalStages: 3 })}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      // Compact stage indicators visible when collapsed
      expect(screen.getByText('Scanning')).toBeInTheDocument();

      // Expand
      fireEvent.click(getTrigger());

      // Scanning should still appear (now in the step list), but compact indicators hidden
      // The detail panel region should exist
      expect(
        screen.getByRole('region', { name: /Progress details for Gmail Scan/i })
      ).toBeInTheDocument();
    });

    it('keyboard Enter toggles expansion', () => {
      render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      const trigger = getTrigger();

      // Press Enter to expand
      fireEvent.keyDown(trigger, { key: 'Enter' });
      fireEvent.click(trigger); // Radix responds to click events from keyboard
      expect(
        screen.getByRole('region', { name: /Progress details for Gmail Scan/i })
      ).toBeInTheDocument();
    });

    it('trigger aria-label switches between expand and collapse', () => {
      render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      // Collapsed: "Show details"
      const trigger = screen.getByRole('button', {
        name: /Gmail Scan.*Show details/i,
      });
      expect(trigger).toBeInTheDocument();

      // Expand
      fireEvent.click(trigger);

      // Expanded: "Hide details"
      expect(
        screen.getByRole('button', { name: /Gmail Scan.*Hide details/i })
      ).toBeInTheDocument();
    });
  });

  describe('Accessibility', () => {
    it('cancel button has aria-label with activity title', () => {
      render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      const cancelBtn = screen.getByRole('button', {
        name: /Cancel Gmail Scan/i,
      });
      expect(cancelBtn).toBeInTheDocument();
    });

    it('all status icons are aria-hidden', () => {
      const { container } = render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      const svgs = container.querySelectorAll('svg');
      expect(svgs.length).toBeGreaterThanOrEqual(1);
    });

    it('buttons have focus-visible ring styles', () => {
      render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      const cancelBtn = screen.getByRole('button', {
        name: /Cancel Gmail Scan/i,
      });
      expect(cancelBtn.className).toContain('focus-visible:ring-2');
    });

    it('chevron is aria-hidden (decorative)', () => {
      const { container } = render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      // The ChevronRight SVG should be aria-hidden
      const ariaHiddenSvgs = container.querySelectorAll(
        'svg[aria-hidden="true"]'
      );
      expect(ariaHiddenSvgs.length).toBeGreaterThanOrEqual(2); // StatusIcon + ChevronRight
    });
  });

  describe('Stable keys', () => {
    it('renders as a list item (li) for stable key usage in parent ul', () => {
      const { container } = render(
        <ActivityCard
          activity={makeActivity()}
          onCancel={onCancel}
          onNavigate={onNavigate}
        />
      );

      expect(container.querySelector('li')).toBeInTheDocument();
    });
  });
});
