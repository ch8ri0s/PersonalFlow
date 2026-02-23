// SPDX-License-Identifier: EUPL-1.2
/**
 * UI Table/List Types
 *
 * Types specific to table and list components.
 * These types are not shared with the backend.
 */

import type { Contact } from '../domain/contact';
import type { Organization } from '../domain/company';

// =============================================================================
// Contact List/Table Types
// =============================================================================

/**
 * Props for ContactList component
 */
export interface ContactListProps {
  contacts?: Contact[];
  loading?: boolean;
  onContactClick?: (contact: Contact) => void;
  onCreateContact?: () => void;
  onDeleteContact?: (id: string) => void;
  showActions?: boolean;
}

// =============================================================================
// Organization List Types
// =============================================================================

/**
 * Props for OrganizationList component
 */
export interface OrganizationListProps {
  organizations?: Organization[];
  loading?: boolean;
  isLoading?: boolean;
  onSelect: (organization: Organization) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}

/**
 * Props for OrganizationDetail component
 */
export interface OrganizationDetailProps {
  organization?: Organization;
  contacts?: Contact[];
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
  onEnrichFromLinkedIn?: (id: string) => void;
  isLoading?: boolean;
  isEnriching?: boolean;
}

// =============================================================================
// Reminder List Types
// =============================================================================

/**
 * Reminder entity type (frontend camelCase)
 */
export interface Reminder {
  id: string;
  contactId: string;
  contactName?: string;
  remindAt: number;
  note?: string;
  completed: boolean;
  createdAt: number;
  updatedAt: number;
  title?: string;
  description?: string;
  dueDate?: number;
  reminderDate?: number;
}

/**
 * Props for ReminderList component
 */
export interface ReminderListProps {
  reminders?: Reminder[];
  loading?: boolean;
  onCompleteReminder?: (id: string) => void;
  onDeleteReminder?: (id: string) => void;
}

// =============================================================================
// Report Types
// =============================================================================

/**
 * Report entity type
 */
export interface Report {
  id: string;
  name: string;
  type: string;
  generatedAt: Date;
  [key: string]: unknown;
}

// =============================================================================
// Interaction Types
// =============================================================================

/**
 * Interaction entity type
 */
export interface Interaction {
  id: string;
  contactId: string;
  type: string;
  metadata?: Record<string, unknown>;
  occurredAt: number;
}
