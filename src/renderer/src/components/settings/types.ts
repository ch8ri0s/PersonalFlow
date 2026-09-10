// SPDX-License-Identifier: EUPL-1.2
import type React from 'react';

export interface Message {
  type: 'success' | 'error' | 'info';
  text: string;
}

export interface IntegrationStatus {
  connected: boolean;
  authenticated?: boolean;
  email?: string;
  lastSync?: Date;
  error?: string;
  /**
   * Story 62.6 — connected but blocked by an explicit consent revocation.
   * Derived from `useConsent()` (`granted === false` + `revokedAt`), never
   * from `error` or `OAUTH_REAUTH_REQUIRED`. Absence alone is not blocked.
   */
  consentBlocked?: boolean;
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
  onConnect: (serviceId: string) => Promise<void>;
  onDisconnect: (serviceId: string) => Promise<void>;
  onRefresh: (serviceId: string) => Promise<void>;
  /** Story 62.6 AC3 — reload statuses + consent after grant/revoke. */
  onConsentChange?: () => Promise<void>;
}

export interface IntegrationsPanelProps {
  services: IntegrationService[];
  actions: IntegrationActions;
  onShowMessage: (type: Message['type'], text: string) => void;
}
