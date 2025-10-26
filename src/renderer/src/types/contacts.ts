import type { Contact as DBContact } from '../../../types/database';

// Frontend types use camelCase (transformed from backend snake_case)
export interface ContactEmail {
  id: string;
  contactId: string;
  email: string;
  type: 'work' | 'personal' | 'other';
  isPrimary: boolean;
  createdAt: string;
}

export interface ContactPhone {
  id: string;
  contactId: string;
  phone: string;
  type: 'work' | 'mobile' | 'home' | 'other';
  isWhatsapp: boolean;
  isPrimary: boolean;
  createdAt: string;
}

export interface MeetingId {
  id: string;
  contactId: string;
  platform: 'google_meet' | 'zoom' | 'teams' | 'other';
  meetingId: string;
  personalLink?: string | null;
  displayName?: string | null;
  isPrimary: boolean;
  createdAt: string;
}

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

// Frontend Contact type uses camelCase
export interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  displayName?: string | null;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  companyId?: string | null;
  jobTitle?: string | null;
  position?: string | null; // Alias for jobTitle
  title?: string | null;
  notes?: string | null;
  bio?: string | null;
  linkedin?: string | null;
  twitter?: string | null;
  github?: string | null;
  website?: string | null;
  description?: string | null;
  avatarUrl?: string | null;
  location?: string | null;
  userId?: string;
  orgId?: string;
  source?: string | null;
  createdAt: string;
  updatedAt: string;
  lastContacted?: string | null;
  tags?: string[];
  // Multi-field support with camelCase types
  emails?: ContactEmail[];
  phones?: ContactPhone[];
  meetingIds?: MeetingId[];
  addresses?: ContactAddress[];
  [key: string]: any; // Allow for additional fields
}

// Type-safe conversion functions (frontend camelCase)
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

export function convertMeetingIDsToContactMeetingIds(
  meetingIds: any[],
  contactId: string
): MeetingId[] {
  return meetingIds.map((meeting, index) => ({
    id: `temp_${index}`,
    contactId,
    platform: meeting.platform || 'zoom',
    meetingId: meeting.meetingId || meeting.meeting_id || meeting,
    isPrimary: index === 0,
    createdAt: new Date().toISOString(),
  }));
}

// Convert backend snake_case to frontend camelCase
// eslint-disable-next-line complexity
export function mapDBContactToUIContact(dbContact: DBContact): Contact {
  return {
    id: dbContact.id,
    firstName: dbContact.first_name,
    lastName: dbContact.last_name || '',
    email: dbContact.email ?? undefined,
    phone: dbContact.phone ?? undefined,
    company: dbContact.company ?? undefined,
    jobTitle: dbContact.job_title ?? undefined,
    notes: dbContact.notes ?? undefined,
    linkedin: dbContact.linkedin ?? undefined,
    twitter: dbContact.twitter ?? undefined,
    website: dbContact.website ?? undefined,
    description: dbContact.description ?? undefined,
    avatarUrl: dbContact.avatar_url ?? undefined,
    createdAt: dbContact.created_at,
    updatedAt: dbContact.updated_at,
    lastContacted: dbContact.last_contacted ?? undefined,
    tags: dbContact.tags || [],
    // Convert nested arrays from snake_case to camelCase
    emails: (dbContact.emails || []).map((e) => ({
      id: e.id,
      contactId: e.contact_id,
      email: e.email,
      type: e.type,
      isPrimary: e.is_primary,
      createdAt: e.created_at,
    })),
    phones: (dbContact.phones || []).map((p) => ({
      id: p.id,
      contactId: p.contact_id,
      phone: p.phone,
      type: p.type,
      isWhatsapp: p.is_whatsapp,
      isPrimary: p.is_primary,
      createdAt: p.created_at,
    })),
    meetingIds: (dbContact.meeting_ids || []).map((m) => ({
      id: m.id,
      contactId: m.contact_id,
      platform: m.platform,
      meetingId: m.meeting_id,
      isPrimary: m.is_primary,
      createdAt: m.created_at,
    })),
    addresses: (dbContact.addresses || []).map((a) => ({
      id: a.id,
      contactId: a.contact_id,
      street: a.street,
      city: a.city,
      state: a.state,
      postalCode: a.postal_code,
      country: a.country,
      type: a.type,
      isPrimary: a.is_primary,
      createdAt: a.created_at,
    })),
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
  contactId: string;
  content: string;
  createdAt: number;
  updatedAt?: number;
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
    jobTitle?: string;
    company?: string;
  };
  confidence: number;
}
