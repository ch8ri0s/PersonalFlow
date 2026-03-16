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
}

export interface IntegrationsPanelProps {
  services: IntegrationService[];
  actions: IntegrationActions;
  onShowMessage: (type: Message['type'], text: string) => void;
}
