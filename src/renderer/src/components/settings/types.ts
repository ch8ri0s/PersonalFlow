// SPDX-License-Identifier: EUPL-1.2
import type React from 'react';
import type {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../../services/kg/privacy/consentInterlock';

export type ConsentBlockReason =
  typeof CONSENT_REQUIRED_CODE | typeof CONSENT_UNAVAILABLE_CODE;

export interface Message {
  type: 'success' | 'error' | 'info';
  text: string;
}

export interface IntegrationStatus {
  /**
   * False when the integration's OAuth app is not configured in this build
   * (Outlook without MICROSOFT_CLIENT_ID) — its card is then hidden unless
   * already connected (so it can still be disconnected).
   * Absent means "not reported" (every other integration).
   */
  configured?: boolean;
  connected: boolean;
  authenticated?: boolean;
  email?: string;
  lastSync?: Date;
  error?: string;
  /** Story 62.6 — connected but blocked by the persisted consent interlock. */
  consentBlocked?: boolean;
  /** Distinguishes missing/withdrawn consent from an unreadable consent store. */
  consentBlockReason?: ConsentBlockReason;
  /**
   * True when the consent record carries a revocation stamp: consent was
   * withdrawn, not merely never given (DW-258). Renderer-only wording input;
   * the block decision stays `consentBlockReason`.
   */
  consentWithdrawn?: boolean;
  // Apple Contacts specific — populated from settings on load
  contactCount?: number;
  lastImportAt?: string;
  lastImportStats?: {
    created: number;
    updated: number;
    conflicts: number;
    errors: number;
  };
}

export interface IntegrationService {
  id: string;
  name: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  status: IntegrationStatus;
  isLoading?: boolean;
  comingSoon?: boolean;
}

export interface IntegrationActions {
  onConnect: (serviceId: string) => Promise<void | { oauthAttemptId: string }>;
  onDisconnect: (serviceId: string) => Promise<void>;
  onRefresh: (serviceId: string) => Promise<void>;
  /** Story 62.6 AC3 — reload statuses + consent after grant/revoke. */
  onConsentChange?: () => Promise<void>;
  /**
   * Re-read the consent snapshot the cards are stamped from, after a grant
   * written by the connect disclosure (DW-252).
   */
  onConsentGranted?: () => Promise<void>;
}

export interface IntegrationsPanelProps {
  services: IntegrationService[];
  actions: IntegrationActions;
  onShowMessage: (type: Message['type'], text: string) => void;
}
