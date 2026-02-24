// SPDX-License-Identifier: EUPL-1.2
/**
 * UI Types - Central Export
 *
 * Types specific to React components and UI state.
 * These types are not shared with the backend.
 *
 * Import from specific modules for cleaner imports:
 * - import { ValidationErrors } from '@/types/ui/forms'
 * - import { ContactListProps } from '@/types/ui/tables'
 * - import { HeaderProps } from '@/types/ui/layout'
 */

// =============================================================================
// Form Types
// =============================================================================
export type {
  // Validation
  ValidationError,
  ValidationErrors,
  ValidationState,
  // Contact forms
  ContactFormProps,
  ContactModalState,
  EnrichmentData,
  UnifiedContactModalProps,
  // Organization forms
  OrganizationFormProps,
  // Settings forms
  SettingsProps,
  AppSettings,
  AIModel,
  User,
} from './forms';

// =============================================================================
// Table/List Types
// =============================================================================
export type {
  // Contact list
  ContactListProps,
  // Organization list
  OrganizationListProps,
  OrganizationDetailProps,
  // Reminder list
  Reminder,
  ReminderListProps,
  // Reports
  Report,
  // Interactions
  Interaction,
} from './tables';

// =============================================================================
// Layout Types
// =============================================================================
export type { HeaderProps, SidebarProps } from './layout';
