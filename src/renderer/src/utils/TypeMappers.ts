// SPDX-License-Identifier: EUPL-1.2
import {
  Contact as DbContact,
  Organization as DbOrganization,
} from '../../../types/database';
import { Contact, Organization } from '../types/index';

/**
 * Convert database Contact (snake_case) to UI Contact (camelCase)
 * Backend stores in snake_case, frontend uses camelCase
 */
// eslint-disable-next-line complexity
export function toUIContact(dbContact: DbContact): Contact {
  return {
    id: dbContact.id,
    firstName: dbContact.first_name,
    lastName: dbContact.last_name,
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
    userId: dbContact.user_id ?? undefined,
    orgId: dbContact.org_id ?? undefined,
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

/**
 * Convert UI Contact (camelCase) to database Contact (snake_case)
 * Frontend uses camelCase, backend stores in snake_case
 */
// eslint-disable-next-line complexity
export function toDBContact(
  uiContact: Partial<Contact>,
  userId?: string
): Partial<DbContact> {
  return {
    id: uiContact.id,
    first_name: uiContact.firstName,
    last_name: uiContact.lastName,
    email: uiContact.email ?? null,
    phone: uiContact.phone ?? null,
    company: uiContact.company ?? null,
    job_title: uiContact.jobTitle ?? null,
    notes: uiContact.notes ?? null,
    linkedin: uiContact.linkedin ?? null,
    twitter: uiContact.twitter ?? null,
    website: uiContact.website ?? null,
    description: uiContact.description ?? null,
    avatar_url: uiContact.avatarUrl ?? null,
    user_id: userId || uiContact.userId,
    org_id: uiContact.orgId ?? null,
    created_at: uiContact.createdAt || new Date().toISOString(),
    updated_at: uiContact.updatedAt || new Date().toISOString(),
    last_contacted: uiContact.lastContacted ?? null,
    tags: uiContact.tags || [],
    // Convert nested arrays from camelCase to snake_case
    emails: (uiContact.emails || []).map((e) => ({
      id: e.id,
      contact_id: e.contactId,
      email: e.email,
      type: e.type,
      is_primary: e.isPrimary,
      created_at: e.createdAt,
    })),
    phones: (uiContact.phones || []).map((p) => ({
      id: p.id,
      contact_id: p.contactId,
      phone: p.phone,
      type: p.type,
      is_whatsapp: p.isWhatsapp,
      is_primary: p.isPrimary,
      created_at: p.createdAt,
    })),
    meeting_ids: (uiContact.meetingIds || []).map((m) => ({
      id: m.id,
      contact_id: m.contactId,
      platform: m.platform,
      meeting_id: m.meetingId,
      is_primary: m.isPrimary,
      created_at: m.createdAt,
    })),
    addresses: (uiContact.addresses || []).map((a) => ({
      id: a.id,
      contact_id: a.contactId,
      street: a.street,
      city: a.city,
      state: a.state,
      postal_code: a.postalCode,
      country: a.country,
      type: a.type,
      is_primary: a.isPrimary,
      created_at: a.createdAt,
    })),
  };
}

/**
 * Alias for toUIContact - maps database Contact to UI Contact
 * @deprecated Use toUIContact instead
 */
export const mapContactFromDb = toUIContact;

export const mapOrganizationFromDb = (
  dbOrganization: DbOrganization
): Organization => {
  return {
    id: dbOrganization.id,
    name: dbOrganization.name,
    domain: dbOrganization.domain ?? undefined,
    industry: dbOrganization.industry ?? undefined,
    sector: dbOrganization.sector ?? undefined,
    size: dbOrganization.size ?? undefined,
    location: dbOrganization.location ?? undefined,
    website: dbOrganization.website ?? undefined,
    description: dbOrganization.description ?? undefined,
    linkedinUrl: dbOrganization.linkedin ?? undefined,
    logoUrl: dbOrganization.logo_url ?? undefined,
    // Convert snake_case timestamps to camelCase strings
    createdAt: dbOrganization.created_at,
    updatedAt: dbOrganization.updated_at,
  };
};
