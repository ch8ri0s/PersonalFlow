import type { Contact as DBContact } from '../../../types/database';

export interface Contact {
  id: string;
  first_name: string;
  last_name?: string;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  job_title?: string | null;
  notes?: string[] | null;
  linkedin?: string | null;
  twitter?: string | null;
  website?: string | null;
  description?: string | null;
  user_id: string;
  org_id?: string;
  created_at: string;
  updated_at: string;
  tags?: string[];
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