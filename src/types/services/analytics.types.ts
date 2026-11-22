// SPDX-License-Identifier: EUPL-1.2
/**
 * Analytics-related service and payload type definitions.
 */
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { BaseService } from './base.types';

// Analytics types
export interface AnalyticsEvent {
  event: string;
  properties?: Record<string, any>;
}

export interface AnalyticsUser {
  id: string;
  properties?: Record<string, any>;
}

export interface AnalyticsCompany {
  id: string;
  properties?: Record<string, any>;
}

// Privacy-compliant analytics service types
export interface AnalyticsService extends BaseService {
  hasConsent(): boolean;
  requestConsent(consent: {
    analyticsEnabled: boolean;
    allowErrorReporting: boolean;
    allowUsageMetrics: boolean;
  }): Promise<boolean>;
  revokeConsent(): Promise<boolean>;
  trackUsage(event: string, properties?: Record<string, any>): Promise<void>;
  trackError(error: Error, context?: Record<string, any>): Promise<void>;
  getPrivacySettings(): {
    analyticsEnabled: boolean;
    consentGiven: boolean;
    consentDate: string | null;
    dataRetentionDays: number;
    allowErrorReporting: boolean;
    allowUsageMetrics: boolean;
  };
  getAnalyticsStatus(): {
    consentGiven: boolean;
    analyticsEnabled: boolean;
    consentDate: string | null;
    dataRetentionDays: number;
    localEventsCount: number;
    canDeleteData: boolean;
  };
  deleteAllData(): Promise<{
    localEventsDeleted: number;
    settingsCleared: boolean;
  }>;
}

// PostHog Analytics Service interface — dumb pipe (no consent logic)
export interface PostHogAnalyticsService {
  start(
    apiKey: string,
    host: string,
    options?: {
      distinctId?: string;
      super_properties?: Record<string, unknown>;
    }
  ): Promise<ServiceResult<boolean>>;
  stop(): void;
  /** App quit: flush queued events (bounded), then release the client. */
  shutdown?(timeoutMs?: number): Promise<void>;
  capture(event: string, properties?: Record<string, any>): void;
  identify(userId: string, properties?: Record<string, any>): void;
  flush(): Promise<void>;
  isClientLoaded(): boolean;
}
