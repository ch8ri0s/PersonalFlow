import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import PrivacySettingsPanel from '../../../../src/renderer/src/components/settings/panels/PrivacySettingsPanel';

// Mock sub-components to isolate orchestrator tests
vi.mock(
  '../../../../src/renderer/src/components/settings/panels/DataStoragePanel',
  () => ({
    default: () => <div data-testid="data-storage-panel">DataStoragePanel</div>,
  })
);

vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/TelemetrySettings',
  () => ({
    default: () => (
      <div data-testid="telemetry-settings">TelemetrySettings</div>
    ),
  })
);

vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/AuditLogView',
  () => ({
    default: ({ highlightedEntryId }: { highlightedEntryId?: string }) => (
      <div
        data-testid="audit-log-view"
        data-highlighted={highlightedEntryId ?? ''}
      >
        AuditLogView
      </div>
    ),
  })
);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('PrivacySettingsPanel', () => {
  describe('collapsible sections', () => {
    it('renders 3 collapsible section triggers', () => {
      render(<PrivacySettingsPanel />);

      expect(
        screen.getByTestId('privacy-section-data-storage')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('privacy-section-analytics')
      ).toBeInTheDocument();
      expect(screen.getByTestId('privacy-section-audit')).toBeInTheDocument();
    });

    // Consent management lives on the Integrations tab (IntegrationDetailDialog
    // shows consent state + the data-access manifest). Keeping a second copy
    // here gave users two places to reason about the same thing.
    it('does not render a consent management section', () => {
      render(<PrivacySettingsPanel />);

      expect(screen.queryByTestId('privacy-section-consent')).toBeNull();
      expect(screen.queryByText('consentManagement')).toBeNull();
    });

    it('all sections are collapsed by default', () => {
      render(<PrivacySettingsPanel />);

      expect(
        screen.queryByTestId('data-storage-panel')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('telemetry-settings')
      ).not.toBeInTheDocument();
      expect(screen.queryByTestId('audit-log-view')).not.toBeInTheDocument();
    });

    it('expands data-storage section on click and shows DataStoragePanel', () => {
      render(<PrivacySettingsPanel />);

      const trigger = screen.getByTestId('privacy-section-data-storage');
      fireEvent.click(trigger.querySelector('button')!);

      expect(screen.getByTestId('data-storage-panel')).toBeInTheDocument();
    });

    it('expands analytics section on click and shows TelemetrySettings', () => {
      render(<PrivacySettingsPanel />);

      const trigger = screen.getByTestId('privacy-section-analytics');
      fireEvent.click(trigger.querySelector('button')!);

      expect(screen.getByTestId('telemetry-settings')).toBeInTheDocument();
    });

    it('expands audit section on click and shows AuditLogView', () => {
      render(<PrivacySettingsPanel />);

      const trigger = screen.getByTestId('privacy-section-audit');
      fireEvent.click(trigger.querySelector('button')!);

      expect(screen.getByTestId('audit-log-view')).toBeInTheDocument();
    });

    it('collapses previously open section when another is clicked', () => {
      render(<PrivacySettingsPanel />);

      // Open data-storage
      const dsSection = screen.getByTestId('privacy-section-data-storage');
      fireEvent.click(dsSection.querySelector('button')!);
      expect(screen.getByTestId('data-storage-panel')).toBeInTheDocument();

      // Open analytics → data-storage should collapse
      const analyticsSection = screen.getByTestId('privacy-section-analytics');
      fireEvent.click(analyticsSection.querySelector('button')!);
      expect(
        screen.queryByTestId('data-storage-panel')
      ).not.toBeInTheDocument();
      expect(screen.getByTestId('telemetry-settings')).toBeInTheDocument();
    });

    it('collapses section when clicking the same trigger again', () => {
      render(<PrivacySettingsPanel />);

      const trigger = screen.getByTestId('privacy-section-data-storage');
      fireEvent.click(trigger.querySelector('button')!);
      expect(screen.getByTestId('data-storage-panel')).toBeInTheDocument();

      fireEvent.click(trigger.querySelector('button')!);
      expect(
        screen.queryByTestId('data-storage-panel')
      ).not.toBeInTheDocument();
    });
  });

  // Story 69.9: the Settings page passes a deep-link request down, because
  // this panel is unmounted while the Integrations tab is active.
  describe('deep-link request', () => {
    it('mounts with the requested section open and the entry handed down', () => {
      render(
        <PrivacySettingsPanel
          openSectionRequest="audit"
          highlightedAuditEntryId="audit-7"
          requestId={1}
        />
      );

      expect(screen.getByTestId('audit-log-view')).toHaveAttribute(
        'data-highlighted',
        'audit-7'
      );
    });

    it('re-opens the section on a repeated request after the user closed it', () => {
      const { rerender } = render(
        <PrivacySettingsPanel openSectionRequest="audit" requestId={1} />
      );
      const trigger = screen.getByTestId('privacy-section-audit');
      fireEvent.click(trigger.querySelector('button')!);
      expect(screen.queryByTestId('audit-log-view')).not.toBeInTheDocument();

      rerender(
        <PrivacySettingsPanel openSectionRequest="audit" requestId={2} />
      );
      expect(screen.getByTestId('audit-log-view')).toBeInTheDocument();
    });
  });

  describe('data-testid', () => {
    it('uses default data-testid', () => {
      render(<PrivacySettingsPanel />);

      expect(screen.getByTestId('privacy-settings-panel')).toBeInTheDocument();
    });

    it('applies custom data-testid when provided', () => {
      render(<PrivacySettingsPanel data-testid="custom-privacy" />);

      expect(screen.getByTestId('custom-privacy')).toBeInTheDocument();
    });
  });
});
