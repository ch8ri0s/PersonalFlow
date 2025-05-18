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

export interface Organization {
  id: string;
  name: string;
  domain?: string;
  description?: string;
  industry?: string;
  size?: string;
  location?: string;
  logo?: string;
  website?: string;
  linkedin?: string;
  twitter?: string;
  facebook?: string;
  user_id: string;
  created_at: string;
  updated_at: string;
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
