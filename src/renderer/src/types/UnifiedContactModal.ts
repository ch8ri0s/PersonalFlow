// SPDX-License-Identifier: EUPL-1.2
/**
 * UnifiedContactModal Types
 *
 * Re-exports from canonical source for backward compatibility.
 * New code should import from './domain' or './ui' directly.
 */

// Contact method types
export type {
  ContactMethodEntry,
  MeetingIdEntry as MeetingIDEntry,
} from './domain/contact';

// Merge/duplicate types
export type {
  DuplicateContact,
  DuplicateCheckResult,
  DeduplicationServiceConfig,
} from './domain/merge';

// UI types
export type {
  ValidationError,
  ValidationState,
  ContactModalState,
  EnrichmentData,
  UnifiedContactModalProps,
} from './ui';

// Re-export ContactFormData with extensions for modal use
import type { ContactFormData as BaseContactFormData } from './domain/contact';
import type { ContactMethodEntry, MeetingIdEntry } from './domain/contact';

/**
 * Extended form data for UnifiedContactModal
 */
export interface UnifiedContactFormData extends BaseContactFormData {
  displayName?: string;
  emails: Array<ContactMethodEntry & { id?: string }>;
  phones: Array<ContactMethodEntry & { id?: string }>;
  addresses?: Array<ContactMethodEntry & { id?: string }>;
  meetingIds?: MeetingIdEntry[];
  company?: string;
  skipDuplicateCheck?: boolean;
}
