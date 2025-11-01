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

// REMOVED: mapDBContactToUIContact function
// IPC handlers now handle snake_case to camelCase transformation via transformEntityToContact
// No manual transformation needed in frontend code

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
