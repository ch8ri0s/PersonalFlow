import type {
  Contact as DBContact,
  ContactEmail,
  ContactPhone,
  ContactMeetingId,
  ContactAddress,
} from '../../../types/database';

export interface Contact {
  id: string;
  first_name: string;
  last_name: string; // Make required to match database
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  job_title?: string | null;
  notes?: string | null;
  linkedin?: string | null;
  twitter?: string | null;
  website?: string | null;
  description?: string | null;
  avatar_url?: string | null;
  user_id?: string; // Make optional for UI compatibility
  org_id?: string;
  created_at: string;
  updated_at: string;
  last_contacted?: string | null;
  tags?: string[];
  // Multi-field support with proper types
  emails?: ContactEmail[];
  phones?: ContactPhone[];
  meeting_ids?: ContactMeetingId[];
  addresses?: ContactAddress[];
  [key: string]: any; // Allow for additional fields
}

// Type-safe conversion functions
export function convertStringArrayToContactEmails(
  emails: string[],
  contactId: string
): ContactEmail[] {
  return emails.map((email, index) => ({
    id: `temp_${index}`,
    contact_id: contactId,
    email: email,
    type: 'work',
    is_primary: index === 0,
    created_at: new Date().toISOString(),
  }));
}

export function convertStringArrayToContactPhones(
  phones: string[],
  contactId: string
): ContactPhone[] {
  return phones.map((phone, index) => ({
    id: `temp_${index}`,
    contact_id: contactId,
    phone: phone,
    type: 'work',
    is_whatsapp: false,
    is_primary: index === 0,
    created_at: new Date().toISOString(),
  }));
}

export function convertMeetingIDsToContactMeetingIds(
  meetingIds: any[],
  contactId: string
): ContactMeetingId[] {
  return meetingIds.map((meeting, index) => ({
    id: `temp_${index}`,
    contact_id: contactId,
    platform: meeting.platform || 'zoom',
    meeting_id: meeting.meeting_id || meeting,
    is_primary: index === 0,
    created_at: new Date().toISOString(),
  }));
}

// eslint-disable-next-line complexity
export function mapDBContactToUIContact(dbContact: DBContact): Contact {
  return {
    ...dbContact,
    // Ensure required fields
    last_name: dbContact.last_name || '', // Convert null to empty string for UI
    // Convert null values to undefined for UI components
    email: dbContact.email ?? undefined,
    phone: dbContact.phone ?? undefined,
    company: dbContact.company ?? undefined,
    job_title: dbContact.job_title ?? undefined,
    notes: dbContact.notes ?? undefined,
    linkedin: dbContact.linkedin ?? undefined,
    twitter: dbContact.twitter ?? undefined,
    website: dbContact.website ?? undefined,
    description: dbContact.description ?? undefined,
    org_id: dbContact.org_id ?? undefined,
    avatar_url: dbContact.avatar_url ?? undefined,
    last_contacted: dbContact.last_contacted ?? undefined,
    // Preserve multi-field arrays
    emails: dbContact.emails || [],
    phones: dbContact.phones || [],
    meeting_ids: dbContact.meeting_ids || [],
    addresses: dbContact.addresses || [],
    tags: dbContact.tags || [],
    // Ensure required fields are preserved
    user_id: dbContact.user_id,
  };
}

export interface ContactUpdateResponse {
  success: boolean;
  data: Contact;
  error?: string;
}

export interface ContactCreateResponse {
  success: boolean;
  data: Contact;
  error?: string;
}

export interface Note {
  id: string;
  contact_id: string;
  content: string;
  created_at: number;
  updated_at?: number;
}

export interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

// Import LinkedIn enhancement type
import type { LinkedInEnhancementResult } from '../services/LinkedInEnhancementService';

// Union type for all enhancement result types
export type AnyEnhancementResult =
  | EnhancementResult
  | LinkedInEnhancementResult;

export interface Relationship {
  id: string;
  type: string;
  person: {
    id?: string;
    name: string;
    job_title?: string;
    company?: string;
  };
  confidence: number;
}
