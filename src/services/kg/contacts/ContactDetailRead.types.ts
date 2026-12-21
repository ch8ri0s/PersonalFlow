// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC DTOs for contact:getDetail (camelCase for the renderer).
 */

import type { RelationshipService } from '../RelationshipService.types';
import type { ContactHydrationService } from './ContactHydrationService';

export interface EmploymentCompany {
  id: string;
  name: string;
  industry?: string;
  description?: string;
  website?: string;
  location?: string;
}

export interface Employment {
  relationId: string;
  companyId: string;
  companyName: string;
  position?: string;
  startDate?: string;
  endDate?: string;
  isCurrent: boolean;
  company?: EmploymentCompany;
}

export interface ContactNote {
  id: string;
  content: string;
  title?: string;
  createdAt: string;
  createdBy?: string;
}

export interface ContactEmail {
  id: string;
  contactId: string;
  email: string;
  type: string;
  isPrimary: boolean;
  createdAt: string;
}

export interface ContactPhone {
  id: string;
  contactId: string;
  phone: string;
  type: string;
  isPrimary: boolean;
  isWhatsapp: boolean;
  country?: string;
  createdAt: string;
}

export interface LastInteraction {
  date: string | null;
  type: 'Note' | 'Meeting' | 'Call' | null;
  summary?: string;
}

export interface HydratedContactResponse {
  contact: {
    id: string;
    firstName: string;
    lastName: string;
    displayName?: string;
    jobTitle?: string;
    bio?: string;
    tags: string[];
    emails: ContactEmail[];
    phones: ContactPhone[];
    linkedin?: string;
    twitter?: string;
    github?: string;
    website?: string;
    location?: string;
    notes?: string;
    avatarUrl?: string;
    confidence?: number;
    source?: string;
    createdAt: string;
    updatedAt: string;
  };
  employment: Employment[];
  notes?: ContactNote[];
  lastInteraction?: LastInteraction;
}

export interface ContactDetailReadParams {
  id: string;
  include_employment?: boolean;
  include_notes?: boolean;
  include_last_interaction?: boolean;
}

export interface ContactDetailReadDeps {
  kgEntityService: any;
  kgRelationshipService: RelationshipService | null;
  contactHydrationService: ContactHydrationService | null;
}
