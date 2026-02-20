import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import PrivacySettingsPanel from '../../../../src/renderer/src/components/settings/panels/PrivacySettingsPanel';

// Mock sub-components to isolate orchestrator tests
vi.mock(
  '../../../../src/renderer/src/components/settings/panels/DataStoragePanel',
  () => ({
    default: () => (
      <div data-testid="data-storage-panel">DataStoragePanel</div>
    ),
  })
);

vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/ConsentToggle',
  () => ({
    default: () => <div data-testid="consent-toggle">ConsentToggle</div>,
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
    default: () => <div data-testid="audit-log-view">AuditLogView</div>,
  })
);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('PrivacySettingsPanel', () => {
  describe('collapsible sections', () => {
    it('renders 4 collapsible section triggers', () => {
      render(<PrivacySettingsPanel />);

      expect(screen.getByTestId('privacy-section-data-storage')).toBeInTheDocument();
      expect(screen.getByTestId('privacy-section-consent')).toBeInTheDocument();
      expect(screen.getByTestId('privacy-section-analytics')).toBeInTheDocument();
      expect(screen.getByTestId('privacy-section-audit')).toBeInTheDocument();
    });

    it('all sections are collapsed by default', () => {
      render(<PrivacySettingsPanel />);

      expect(screen.queryByTestId('data-storage-panel')).not.toBeInTheDocument();
      expect(screen.queryByTestId('consent-toggle')).not.toBeInTheDocument();
      expect(screen.queryByTestId('telemetry-settings')).not.toBeInTheDocument();
      expect(screen.queryByTestId('audit-log-view')).not.toBeInTheDocument();
    });

    it('expands data-storage section on click and shows DataStoragePanel', () => {
      render(<PrivacySettingsPanel />);

      const trigger = screen.getByTestId('privacy-section-data-storage');
      fireEvent.click(trigger.querySelector('button')!);

      expect(screen.getByTestId('data-storage-panel')).toBeInTheDocument();
    });

    it('expands consent section on click and shows ConsentToggle', () => {
      render(<PrivacySettingsPanel />);

      const trigger = screen.getByTestId('privacy-section-consent');
      fireEvent.click(trigger.querySelector('button')!);

      expect(screen.getByTestId('consent-toggle')).toBeInTheDocument();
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

      // Open consent → data-storage should collapse
      const consentSection = screen.getByTestId('privacy-section-consent');
      fireEvent.click(consentSection.querySelector('button')!);
      expect(screen.queryByTestId('data-storage-panel')).not.toBeInTheDocument();
      expect(screen.getByTestId('consent-toggle')).toBeInTheDocument();
    });

    it('collapses section when clicking the same trigger again', () => {
      render(<PrivacySettingsPanel />);

      const trigger = screen.getByTestId('privacy-section-data-storage');
      fireEvent.click(trigger.querySelector('button')!);
      expect(screen.getByTestId('data-storage-panel')).toBeInTheDocument();

      fireEvent.click(trigger.querySelector('button')!);
      expect(screen.queryByTestId('data-storage-panel')).not.toBeInTheDocument();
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
