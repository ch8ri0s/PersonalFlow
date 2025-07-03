import type { Contact as DBContact, ContactEmail, ContactPhone, ContactMeetingId, ContactAddress } from '../../../types/database';

export interface Contact {
  id: string;
  first_name: string;
  last_name?: string;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  job_title?: string | null;
  notes?: string | null;
  linkedin?: string | null;
  twitter?: string | null;
  website?: string | null;
  description?: string | null;
  user_id: string;
  org_id?: string;
  created_at: string;
  updated_at: string;
  tags?: string[];
  // Multi-field support
  emails?: ContactEmail[];
  phones?: ContactPhone[];
  meeting_ids?: ContactMeetingId[];
  addresses?: ContactAddress[];
  [key: string]: any; // Allow for additional fields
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

export function mapDBContactToUIContact(dbContact: DBContact): Contact {
  return {
    ...dbContact,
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
    last_name: dbContact.last_name ?? undefined,
    // Preserve multi-field arrays
    emails: dbContact.emails || [],
    phones: dbContact.phones || [],
    meeting_ids: dbContact.meeting_ids || [],
    addresses: dbContact.addresses || [],
    // Ensure required fields are preserved
    user_id: dbContact.user_id,
    // Add any other fields as needed
  };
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