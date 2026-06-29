// SPDX-License-Identifier: EUPL-1.2
/**
 * TypeScript definitions for service-related types.
 *
 * This module is a barrel that re-exports the service interfaces grouped by
 * domain under `./services/*`. The public type surface is identical to the
 * previous monolithic file, so importers do not need to change.
 */
import type { ServiceResult } from '../utils/ServiceResultBuilder';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';

// Re-export ServiceResult for convenience
export type { ServiceResult };
export { ServiceResultBuilder };

// Domain-grouped service type modules
export type { BaseService } from './services/base.types';
export type {
  AnalyticsEvent,
  AnalyticsUser,
  AnalyticsCompany,
  AnalyticsService,
  PostHogAnalyticsService,
} from './services/analytics.types';
export type {
  DatabaseServiceConstructor,
  DatabaseService,
} from './services/database.types';
export type { UserService } from './services/user.types';
export type { ContactFilter, SettingsService } from './services/settings.types';
export type { SyncService } from './services/sync.types';
export type {
  TransformersService,
  OpikService,
  EmbeddingsServiceInterface,
} from './services/ai.types';
export type {
  LinkedInScraperService,
  PaymentService,
  ReportingService,
  AgentManager,
  GmailService,
} from './services/integration.types';
export type {
  BiometricAuthenticationService,
  SecureStorageService,
} from './services/security.types';
export type { PerformanceMonitoringService } from './services/monitoring.types';
export type {
  DuplicateReviewServiceInterface,
  EntityMergeServiceInterface,
  DuplicateDetectionServiceInterface,
} from './services/duplicates.types';
export type { Services } from './services/aggregate.types';
export type { Reminder, ReminderService } from './services/reminder.types';
