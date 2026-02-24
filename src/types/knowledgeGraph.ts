// SPDX-License-Identifier: EUPL-1.2
/**
 * TypeScript definitions for Knowledge Graph system
 * These types correspond to the knowledge graph database schema
 */

import type { Contact, Organization } from './database';

// Type alias for compatibility
export type Relation = EntityRelation;

// Enum for entity types
export enum EntityType {
  PERSON = 'person',
  COMPANY = 'company',
  ORGANIZATION = 'company',
  EVENT = 'event',
  PROJECT = 'project',
  LOCATION = 'location',
  SKILL = 'skill',
  TOPIC = 'topic',
}

export interface Entity {
  id: string;
  name: string;
  type: string; // Any string for entity types (Contact, Company, Email, etc.)
  properties: Record<string, any>; // JSON properties stored in database

  // Knowledge Graph metadata
  confidence_score?: number;
  source?: string;
  source_id?: string;

  // Timestamps
  created_at?: Date;
  updated_at?: Date;

  // Populated via joins
  observations?: Observation[];
  relations_from?: EntityRelation[];
  relations_to?: EntityRelation[];
}

export interface Observation {
  id: string;
  entity_id: string;
  content: string;
  observation_type:
    | 'identity'
    | 'behavior'
    | 'preference'
    | 'goal'
    | 'fact'
    | 'skill'
    | 'interest'
    | 'communication_style'
    | 'availability';
  category?: string;
  value_type: 'text' | 'number' | 'boolean' | 'date' | 'json';
  structured_value?: any;
  confidence_score: number;
  source:
    | 'manual'
    | 'ai_inference'
    | 'email_parsing'
    | 'calendar_analysis'
    | 'linkedin_scraping'
    | 'conversation';
  source_reference?: string;
  tags?: string;
  validated_by_user: boolean;
  created_at: string;
  updated_at: string;
  // Populated via joins
  entity?: Entity;
}

export interface EntityRelation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  relation_subtype?: string;
  strength: number;
  confidence_score: number;
  is_bidirectional: boolean;
  start_date?: string;
  end_date?: string;
  metadata?: Record<string, any>;
  source:
    | 'manual'
    | 'ai_inference'
    | 'email_parsing'
    | 'calendar_analysis'
    | 'linkedin_scraping'
    | 'company_tracking';
  source_reference?: string;
  interaction_count: number;
  last_interaction_date?: string;
  tags?: string;
  validated_by_user: boolean;
  created_at: string;
  updated_at: string;
  // Populated via joins
  from_entity?: Entity;
  to_entity?: Entity;
}

export interface ContactEntity {
  contact_id: string;
  entity_id: string;
  is_primary: boolean;
  created_at: string;
  // Populated via joins
  contact?: Contact;
  entity?: Entity;
}

export interface CompanyEntity {
  company_id: string;
  entity_id: string;
  is_primary: boolean;
  created_at: string;
  // Populated via joins
  company?: Organization;
  entity?: Entity;
}

export interface KnowledgeGraphMetadata {
  key: string;
  value: string;
  value_type: 'string' | 'number' | 'boolean' | 'json';
  description?: string;
  updated_at: string;
}

// Input types for creating new records
export interface CreateEntityRequest {
  name: string;
  type: Entity['type'];
  subtype?: string;
  metadata?: Record<string, any>;
  confidence_score?: number;
  source?: Entity['source'];
}

export interface CreateObservationRequest {
  entity_id: string;
  content: string;
  observation_type: Observation['observation_type'];
  category?: string;
  value_type?: Observation['value_type'];
  structured_value?: any;
  confidence_score?: number;
  source?: Observation['source'];
  source_reference?: string;
  tags?: string;
}

export interface CreateEntityRelationRequest {
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  relation_subtype?: string;
  strength?: number;
  confidence_score?: number;
  is_bidirectional?: boolean;
  start_date?: string;
  end_date?: string;
  metadata?: Record<string, any>;
  source?: EntityRelation['source'];
  source_reference?: string;
  tags?: string;
}

// Query interfaces
export interface EntityQuery {
  type?: string | string[]; // Allow any string for entity types
  name_contains?: string;
  confidence_min?: number;
  source?: Entity['source'] | Entity['source'][];
  has_observations?: boolean;
  limit?: number;
  offset?: number;
  order_by?: 'name' | 'created_at' | 'updated_at' | 'confidence_score';
  order_direction?: 'ASC' | 'DESC';
}

export interface ObservationQuery {
  entity_id?: string;
  observation_type?:
    | Observation['observation_type']
    | Observation['observation_type'][];
  category?: string;
  content_contains?: string;
  confidence_min?: number;
  validated_only?: boolean;
  limit?: number;
  offset?: number;
}

export interface RelationQuery {
  from_entity_id?: string;
  to_entity_id?: string;
  entity_id?: string; // either from or to
  relation_type?: string | string[];
  strength_min?: number;
  confidence_min?: number;
  active_only?: boolean; // no end_date
  include_bidirectional?: boolean;
  limit?: number;
  offset?: number;
}

// Network analysis types
export interface EntityNetwork {
  center_entity: Entity;
  entities: Entity[];
  relations: EntityRelation[];
  degrees: number;
  total_nodes: number;
  total_edges: number;
}

export interface RelationshipPath {
  entities: Entity[];
  relations: EntityRelation[];
  path_length: number;
  total_strength: number;
  confidence_score: number;
}

// Analytics types
export interface EntityStats {
  total_entities: number;
  entities_by_type: Record<string, number>;
  total_observations: number;
  observations_by_type: Record<string, number>;
  total_relations: number;
  relations_by_type: Record<string, number>;
  average_confidence: number;
  top_connected_entities: Array<{
    entity: Entity;
    connection_count: number;
  }>;
}

export interface ObservationSummary {
  entity_id: string;
  identity_facts: Observation[];
  behaviors: Observation[];
  preferences: Observation[];
  goals: Observation[];
  skills: Observation[];
  interests: Observation[];
  communication_style: Observation[];
  recent_observations: Observation[];
}

// AI extraction types
export interface KnowledgeExtractionResult {
  entities: CreateEntityRequest[];
  observations: CreateObservationRequest[];
  relations: CreateEntityRelationRequest[];
  confidence_score: number;
  source_reference?: string;
}

export interface RelationshipInferenceResult {
  potential_relations: CreateEntityRelationRequest[];
  confidence_scores: number[];
  evidence: string[];
  requires_validation: boolean;
}

// Common relation types
export const COMMON_RELATION_TYPES = {
  // Professional relationships
  WORKS_WITH: 'works_with',
  WORKS_FOR: 'works_for',
  MANAGES: 'manages',
  REPORTS_TO: 'reports_to',
  COLLEAGUES: 'colleagues',
  FORMER_COLLEAGUES: 'former_colleagues',

  // Personal relationships
  FRIENDS_WITH: 'friends_with',
  FAMILY_OF: 'family_of',
  MENTOR_OF: 'mentor_of',
  MENTORED_BY: 'mentored_by',

  // Business relationships
  CLIENT_OF: 'client_of',
  VENDOR_OF: 'vendor_of',
  PARTNER_WITH: 'partner_with',
  COMPETITOR_OF: 'competitor_of',

  // Knowledge relationships
  EXPERT_IN: 'expert_in',
  INTERESTED_IN: 'interested_in',
  WORKED_ON: 'worked_on',
  PARTICIPATED_IN: 'participated_in',

  // Location relationships
  LIVES_IN: 'lives_in',
  WORKS_IN: 'works_in',
  VISITED: 'visited',

  // Temporal relationships
  PRECEDED: 'preceded',
  FOLLOWED: 'followed',
  CONTEMPORARY_OF: 'contemporary_of',
} as const;

export type CommonRelationType =
  (typeof COMMON_RELATION_TYPES)[keyof typeof COMMON_RELATION_TYPES];

// Common observation categories
export const OBSERVATION_CATEGORIES = {
  // Identity
  NAME: 'name',
  JOB_TITLE: 'job_title',
  COMPANY: 'company',
  LOCATION: 'location',
  EDUCATION: 'education',
  EXPERIENCE_LEVEL: 'experience_level',

  // Preferences
  COMMUNICATION_CHANNEL: 'communication_channel',
  MEETING_TIME: 'meeting_time',
  WORK_STYLE: 'work_style',
  DECISION_STYLE: 'decision_style',

  // Behaviors
  RESPONSE_TIME: 'response_time',
  ACTIVITY_PATTERN: 'activity_pattern',
  MEETING_FREQUENCY: 'meeting_frequency',

  // Skills & Interests
  TECHNICAL_SKILL: 'technical_skill',
  DOMAIN_EXPERTISE: 'domain_expertise',
  HOBBY: 'hobby',
  INDUSTRY_INTEREST: 'industry_interest',

  // Goals
  CAREER_GOAL: 'career_goal',
  PROJECT_GOAL: 'project_goal',
  LEARNING_GOAL: 'learning_goal',
} as const;

export type ObservationCategory =
  (typeof OBSERVATION_CATEGORIES)[keyof typeof OBSERVATION_CATEGORIES];
