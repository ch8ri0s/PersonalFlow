/**
 * TypeScript definitions for database-related types
 */

export interface DatabaseOptions {
  encrypted?: boolean;
  readOnly?: boolean;
  inMemory?: boolean;
  filePath?: string;
  encryptionKey?: string;
}

export interface User {
  id: string;
  username: string;
  email?: string;
  name?: string;
  preferences: Record<string, any>;
  onboarding_completed: number;
  onboarding_step: number;
  created_at: string;
  updated_at: string;
}

export interface Contact {
  id: string;
  first_name: string;
  last_name: string;
  notes?: string | null;
  last_contacted?: string | null;
  created_at: string;
  updated_at: string;
  // Backward compatibility fields (populated from contact_methods)
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  organization?: string | null;
  job_title?: string | null;
  linkedin?: string | null;
  twitter?: string | null;
  website?: string | null;
  avatar_url?: string | null;
  // Multi-contact data (populated via contact_methods and relations)
  emails?: ContactEmail[];
  phones?: ContactPhone[];
  meeting_ids?: ContactMeetingId[];
  companies?: ContactCompany[];
  tags?: string[];
  addresses?: ContactAddress[];
  [key: string]: any; // Allow for additional fields
}

export interface ContactEmail {
  id: string;
  contact_id: string;
  email: string;
  type: 'work' | 'personal' | 'other';
  is_primary: boolean;
  created_at: string;
}

// Graph-first contact method interface
export interface ContactMethod {
  id: string;
  contact_id: string;
  method_type: 'email' | 'phone' | 'meeting' | 'address' | 'social';
  subtype?: string | null;
  value: string;
  is_primary: boolean;
  metadata?: any;
  created_at: string;
  updated_at: string;
}

// Graph entities
export interface Entity {
  id: string;
  type: string;
  name: string;
  description?: string | null;
  properties?: any;
  created_at: string;
  updated_at: string;
}

export interface Observation {
  id: string;
  entity_id: string;
  type: string;
  content: string;
  confidence: number;
  source?: string | null;
  created_at: string;
}

export interface Relation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  type: string;
  properties?: any;
  confidence: number;
  created_at: string;
}

export interface ContactPhone {
  id: string;
  contact_id: string;
  phone: string;
  type: 'work' | 'mobile' | 'home' | 'other';
  is_whatsapp: boolean;
  is_primary: boolean;
  created_at: string;
}

export interface ContactAddress {
  id: string;
  contact_id: string;
  street?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
  type: 'work' | 'home' | 'mailing' | 'other';
  is_primary: boolean;
  created_at: string;
}

export interface ContactMeetingId {
  id: string;
  contact_id: string;
  platform: 'google_meet' | 'zoom' | 'teams' | 'other';
  meeting_id: string;
  is_primary: boolean;
  created_at: string;
}

export interface ContactCompany {
  id: string;
  contact_id: string;
  company_id: string;
  role?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  is_primary: boolean;
  created_at: string;
  // Populated from company table
  company_name?: string;
  company_website?: string;
}

// Company interface - basic structure for simplified services
export interface Company {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  size?: string;
  location?: string;
  website?: string;
  linkedin?: string;
  description?: string;
  logo_url?: string;
  created_at: string;
  updated_at: string;
}

// Company interface is now defined in CompanyService.ts
// This type alias is kept for backward compatibility
export type Organization = {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  size?: string;
  location?: string;
  website?: string;
  linkedin?: string;
  description?: string;
  logo_url?: string;
  logo?: string;
  twitter?: string;
  facebook?: string;
  user_id?: string;
  confidence_score?: number;
  created_at: string;
  updated_at: string;
};

// Graph-first company (entity)
export interface CompanyEntity extends Entity {
  type: 'Company';
  // Company-specific properties in the properties JSON field:
  // domain, industry, sector, size, location, website, linkedin, logo_url, confidence_score
}

export interface DatabaseMetadata {
  key: string;
  value: string;
}

export interface DatabaseTableDefinition {
  name: string;
  columns: string[];
  indices?: string[];
}

export interface EncryptedData {
  iv: string;
  data: string;
}

export interface SyncRecord {
  id: string;
  table_name: string;
  record_id: string;
  operation: 'create' | 'update' | 'delete';
  data: string;
  device_id: string;
  timestamp: number;
  synced: boolean;
  sync_timestamp?: number;
}

export interface Settings {
  key: string;
  value: string;
  encrypted: number;
  created_at: string;
  updated_at: string;
}

export interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

export interface Relationship {
  id: string;
  type: 'colleague' | 'former_colleague' | 'manager' | 'report' | 'partner' | string;
  person: {
    id?: string;
    name: string;
    job_title?: string;
    company?: string;
  };
  confidence: number;
}

export interface ContactEnrichmentLog {
  id: string;
  contact_id: string;
  enrichment_type: string; // 'social', 'title', 'company', etc.
  field_updated: string;
  previous_value: string | null;
  new_value: string | null;
  confidence_score: number;
  source: string | null; // 'linkedin', 'google', 'wikipedia', etc.
  enrichment_agent: string | null; // 'openai', 'anthropic', 'local-model', 'public-scraper', etc.
  created_at: string;
}

export interface Note {
  id: string;
  contact_id: string;
  content: string;
  created_at: string | number;
  updated_at?: string | number;
}

export interface Reminder {
  id: string;
  contact_id: string;
  title: string;
  description?: string;
  due_date: string;
  completed: boolean;
  created_at: string | number;
  updated_at?: string | number;
}
