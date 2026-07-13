// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Domain Types
 *
 * Canonical type definitions for Contact entities.
 * All frontend types use camelCase naming convention.
 *
 * Note: Backend uses snake_case - transformations happen in IPC handlers.
 */

import type { TrackedEntity, EntityId } from './base';

// =============================================================================
// Contact Method Types
// =============================================================================

/**
 * Email entry for a contact (full database format)
 */
export interface ContactEmail {
  id: string;
  contactId: string;
  email: string;
  type: 'work' | 'personal' | 'other';
  isPrimary: boolean;
  createdAt: string;
}

/**
 * Phone entry for a contact (full database format)
 */
export interface ContactPhone {
  id: string;
  contactId: string;
  phone: string;
  type: 'work' | 'mobile' | 'home' | 'other';
  isPrimary: boolean;
  isWhatsapp: boolean;
  /** ISO-3166 alpha-2 country code derived from the number (e.g. "CH", "FR"). */
  country?: string;
  createdAt: string;
}

/**
 * Meeting ID entry for a contact
 */
export interface ContactMeetingId {
  id: string;
  contactId: string;
  platform: 'google_meet' | 'zoom' | 'teams' | 'other';
  meetingId: string;
  personalLink?: string | null;
  displayName?: string | null;
  isPrimary: boolean;
  createdAt: string;
}

/**
 * Address entry for a contact
 */
export interface ContactAddress {
  id: string;
  contactId: string;
  street?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
  type: 'work' | 'home' | 'mailing' | 'other';
  isPrimary: boolean;
  createdAt: string;
}

// =============================================================================
// Simplified Contact Method Types (for forms)
// =============================================================================

/**
 * Simplified email entry for form inputs
 */
export interface EmailEntry {
  id?: string;
  value: string;
  isPrimary: boolean;
  type?: string;
  isVerified?: boolean;
  key?: string;
}

/**
 * Simplified phone entry for form inputs
 */
export interface PhoneEntry {
  id?: string;
  value: string;
  isPrimary: boolean;
  type?: string;
  countryCode?: string;
  key?: string;
}

/**
 * Generic contact method entry (for addresses, etc.)
 */
export interface ContactMethodEntry {
  id?: string;
  value: string;
  isPrimary: boolean;
  type?: string;
}

/**
 * Meeting ID entry for form inputs
 */
export interface MeetingIdEntry {
  id?: string;
  platform: 'zoom' | 'google-meet' | 'teams' | 'webex' | 'other';
  meetingId: string;
  isPrimary: boolean;
}

// =============================================================================
// Contact Entity Types
// =============================================================================

/**
 * Full Contact entity type (camelCase frontend format)
 *
 * This is the canonical Contact type - all contact data should conform to this.
 */
export interface Contact extends TrackedEntity {
  // Core identification
  firstName: string;
  lastName: string;
  displayName?: string | null;

  // Primary contact methods (legacy single-value fields)
  email?: string | null;
  phone?: string | null;

  // Professional info
  jobTitle?: string | null;
  position?: string | null; // Alias for jobTitle
  title?: string | null;
  company?: string | null;
  companyId?: string | null;
  companyName?: string | null;

  // Personal info
  bio?: string | null;
  description?: string | null;
  notes?: string | null;
  location?: string | null;
  avatarUrl?: string | null;
  avatar?: string | null;

  // Social profiles
  linkedin?: string | null;
  linkedinUrl?: string | null;
  twitter?: string | null;
  twitterHandle?: string | null;
  github?: string | null;
  website?: string | null;

  // Ownership
  userId?: string;
  orgId?: string;

  // Activity tracking
  lastContacted?: string | null;
  lastContactedAt?: string | null;

  // Freshness (Story 55.1): last real verification event; null = never verified.
  // Distinct from updatedAt ("last touched") on TrackedEntity.
  lastVerifiedAt?: string | null;

  // Interaction recency (Story 55.5): most-recent durable interaction
  // (Gmail email / calendar meeting), denormalized from contact_interactions.
  // null = never interacted (sorts last). `lastInteractionType` is the 55.4
  // vocabulary ('email' | 'meeting'). Distinct from the legacy `lastInteraction`
  // object above, which was a placeholder for a never-shipped Notes design.
  lastInteractionAt?: string | null;
  lastInteractionType?: string | null;

  // Last interaction (Story 3-4)
  lastInteraction?: {
    date: string | null;
    type: 'Note' | 'Meeting' | 'Call' | null;
    summary?: string;
  } | null;

  // Multi-field collections
  emails?: ContactEmail[];
  phones?: ContactPhone[];
  meetingIds?: ContactMeetingId[];
  addresses?: ContactAddress[];

  // Tags
  tags?: string[];

  // Backend field names (snake_case) - for backward compatibility
  first_name?: string;
  last_name?: string;
  job_title?: string | null;
  company_id?: string | null;
  company_name?: string | null;
  avatar_url?: string | null;
  linkedin_url?: string | null;
  twitter_handle?: string | null;
  last_contacted?: string | null;
  last_contacted_at?: string | null;
  meeting_ids?: ContactMeetingId[];
}

/**
 * Minimal Contact type for lists and summaries
 */
export interface ContactSummary {
  id: EntityId;
  firstName: string;
  lastName: string;
  displayName?: string;
  email?: string;
  company?: string;
  avatarUrl?: string;
}

// =============================================================================
// Contact Form Data Types
// =============================================================================

/**
 * Contact form data for creation/editing
 */
export interface ContactFormData {
  firstName: string;
  lastName: string;
  jobTitle?: string;
  companyName?: string;
  companyId?: string;
  notes?: string;
  linkedinUrl?: string;
  emails: EmailEntry[];
  phones: PhoneEntry[];
  meetingIds?: MeetingIdEntry[];
}

/**
 * Extended form data for streamlined workflow
 */
export interface StreamlinedContactData extends ContactFormData {
  tags?: string[];
  source?: string;
  twitterHandle?: string;
  customFields?: Record<string, unknown>;
}

/**
 * Initial data that can be passed to contact forms
 * Supports both camelCase and snake_case for flexibility
 */
export interface ContactInitialData extends Partial<ContactFormData> {
  id?: string;
  // Backend field names (snake_case) - may be present in initialData
  first_name?: string;
  last_name?: string;
  job_title?: string;
  company?: string | { name: string };
}

// =============================================================================
// Contact Input Types (for create/update operations)
// =============================================================================

/**
 * Input data for creating a contact
 */
export interface CreateContactInput {
  firstName: string;
  lastName?: string;
  email?: string;
  phone?: string;
  jobTitle?: string;
  companyId?: string;
  companyName?: string;
  bio?: string;
  location?: string;
  linkedinUrl?: string;
  notes?: string;
  tags?: string[];
}

/**
 * Input data for updating a contact
 */
export interface UpdateContactInput {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  jobTitle?: string;
  companyId?: string;
  companyName?: string;
  bio?: string;
  location?: string;
  linkedinUrl?: string;
  notes?: string;
  tags?: string[];
}

// =============================================================================
// Contact Response Types
// =============================================================================

/**
 * Response type for contact operations
 */
export interface ContactResponse {
  success: boolean;
  data?: Contact;
  error?: string;
}

/**
 * Alias for backward compatibility
 */
export type ContactUpdateResponse = ContactResponse;
export type ContactCreateResponse = ContactResponse;

// =============================================================================
// Note Types (contact-related)
// =============================================================================

/**
 * Note attached to a contact (camelCase frontend format)
 */
export interface ContactNote {
  id: string;
  contactId: string;
  content: string;
  title?: string;
  createdAt: string;
  updatedAt?: string;
}

// =============================================================================
// Employment Types (contact-company relationships)
// =============================================================================

/**
 * Employment relationship between a contact and a company
 * Represents current or historical job positions
 */
export interface Employment {
  companyId: string;
  companyName: string;
  position?: string;
  startDate?: string;
  endDate?: string;
  isCurrent: boolean;
}

/**
 * Hydrated contact with employment history
 * Used by contact detail page
 */
export interface HydratedContactDetail {
  contact: Contact;
  employment: Employment[];
  notes?: ContactNote[];
}

// =============================================================================
// Relationship Types (contact-related)
// =============================================================================

/**
 * Relationship between contacts
 */
export interface ContactRelationship {
  id: string;
  type: string;
  person: {
    id?: string;
    name: string;
    jobTitle?: string;
    company?: string;
  };
  confidence: number;
}

// =============================================================================
// Enhancement Types
// =============================================================================

/**
 * Result of enhancing a contact field
 */
export interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

// =============================================================================
// Conversion Utilities (type-only exports)
// =============================================================================

/**
 * Convert string array to ContactEmail array
 */
export function convertStringArrayToContactEmails(
  emails: string[],
  contactId: string
): ContactEmail[] {
  return emails.map((email, index) => ({
    id: `temp_${index}`,
    contactId,
    email,
    type: 'work' as const,
    isPrimary: index === 0,
    createdAt: new Date().toISOString(),
  }));
}

/**
 * Convert string array to ContactPhone array
 */
export function convertStringArrayToContactPhones(
  phones: string[],
  contactId: string
): ContactPhone[] {
  return phones.map((phone, index) => ({
    id: `temp_${index}`,
    contactId,
    phone,
    type: 'work' as const,
    isWhatsapp: false,
    isPrimary: index === 0,
    createdAt: new Date().toISOString(),
  }));
}

/**
 * Convert meeting ID data to ContactMeetingId array
 */
export function convertMeetingIdsToContactMeetingIds(
  meetingIds: Array<
    { platform?: string; meetingId?: string; meeting_id?: string } | string
  >,
  contactId: string
): ContactMeetingId[] {
  return meetingIds.map((meeting, index) => ({
    id: `temp_${index}`,
    contactId,
    platform:
      ((typeof meeting === 'object'
        ? meeting.platform
        : undefined) as ContactMeetingId['platform']) || 'zoom',
    meetingId:
      typeof meeting === 'object'
        ? meeting.meetingId || meeting.meeting_id || ''
        : String(meeting),
    isPrimary: index === 0,
    createdAt: new Date().toISOString(),
  }));
}
