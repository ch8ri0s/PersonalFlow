// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Types
 *
 * Re-exports from canonical source for backward compatibility.
 * New code should import from './domain' directly.
 */

export type {
  ContactEmail,
  ContactPhone,
  ContactMeetingId as MeetingId,
  ContactAddress,
  Contact,
  ContactNote as Note,
  EnhancementResult,
  ContactRelationship as Relationship,
  ContactUpdateResponse,
  ContactCreateResponse,
} from './domain/contact';

// Re-export conversion utilities
export {
  convertStringArrayToContactEmails,
  convertStringArrayToContactPhones,
  convertMeetingIdsToContactMeetingIds as convertMeetingIDsToContactMeetingIds,
} from './domain/contact';

// Import for AnyEnhancementResult union type
import type { LinkedInEnhancementResult } from '../services/LinkedInEnhancementService';
import type { EnhancementResult } from './domain/contact';

// Union type for all enhancement result types
export type AnyEnhancementResult =
  | EnhancementResult
  | LinkedInEnhancementResult;
