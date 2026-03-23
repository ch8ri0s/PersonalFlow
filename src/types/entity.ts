// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity types for EntityService
 */

// Person types
export interface PersonCompany {
  id: string;
  role?: string;
  is_primary?: boolean;
  start_date?: string;
  end_date?: string;
  confidence_score?: number;
}

export interface PersonData {
  id?: string;
  first_name: string;
  last_name?: string;
  email?: string;
  phone?: string;
  notes?: string;
  address?: string;
  companies?: PersonCompany[];
  tags?: string[];
  created_at?: string;
  updated_at?: string;
}

// Company types
export interface CompanyData {
  id?: string;
  name: string;
  industry?: string;
  website?: string;
  address?: string;
  notes?: string;
  tags?: string[];
  created_at?: string;
  updated_at?: string;
}

// Deal types
export interface DealParticipant {
  id: string;
  type: 'person' | 'company';
  role?: string;
}

export interface DealData {
  id?: string;
  name: string;
  value?: number;
  currency?: string;
  status?: string;
  stage?: string;
  close_date?: string;
  notes?: string;
  participants?: DealParticipant[];
  created_at?: string;
  updated_at?: string;
}

// Activity types
export interface ActivityActor {
  id?: string;
  type?: 'user' | 'system' | 'ai';
  name?: string;
}

export interface ActivityChannel {
  type: 'email' | 'meeting' | 'call' | 'note' | 'ai';
  metadata?: Record<string, any>;
}

export interface ActivityData {
  id?: string;
  type: string;
  entity_type: string;
  entity_id: string;
  title: string;
  description?: string;
  metadata?: Record<string, any>;
  actor?: ActivityActor;
  channel?: ActivityChannel;
  ai_summary?: string;
  created_at?: string;
}

// Activity timeline options
export interface ActivityTimelineOptions {
  limit?: number;
  offset?: number;
  sort?: 'asc' | 'desc';
  type?: string | string[];
}

// Activity statistics
export interface ActivityStats {
  total: number;
  by_type: Record<string, number>;
  recent_activity?: ActivityData;
}
