// SPDX-License-Identifier: EUPL-1.2
import type { Entity } from '../../../types/kg';
import type { Relation } from '../RelationshipService.types';
import type {
  ContactNote,
  Employment,
  EmploymentCompany,
  HydratedContactResponse,
  LastInteraction,
} from './ContactDetailRead.types';

interface RawEmail {
  id?: string;
  address?: string;
  email?: string;
  type?: string;
  is_primary?: boolean;
  isPrimary?: boolean;
  created_at?: string;
}

interface RawPhone {
  id?: string;
  number?: string;
  phone?: string;
  type?: string;
  is_primary?: boolean;
  isPrimary?: boolean;
  is_whatsapp?: boolean;
  isWhatsapp?: boolean;
  created_at?: string;
  country?: string;
  country_code?: string;
}

function firstString(...vals: unknown[]): string | undefined {
  for (const value of vals) {
    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }
  return undefined;
}

function fallbackNow(iso?: string): string {
  return iso || new Date().toISOString();
}

function mapRawEmails(entity: Entity, emails: RawEmail[]) {
  return emails
    .filter((e) => !!e.id)
    .map((e) => ({
      id: e.id!,
      contactId: entity.id,
      email: firstString(e.address, e.email) || '',
      type: e.type || 'work',
      isPrimary: Boolean(e.is_primary || e.isPrimary),
      createdAt: fallbackNow(e.created_at || entity.created_at),
    }));
}

function mapRawPhones(entity: Entity, phones: RawPhone[]) {
  return phones
    .filter((p) => !!p.id)
    .map((p) => ({
      id: p.id!,
      contactId: entity.id,
      phone: firstString(p.number, p.phone) || '',
      type: p.type || 'mobile',
      isPrimary: Boolean(p.is_primary || p.isPrimary),
      isWhatsapp: Boolean(p.is_whatsapp || p.isWhatsapp),
      country: firstString(p.country, p.country_code),
      createdAt: fallbackNow(p.created_at || entity.created_at),
    }));
}

export function transformContactToFrontend(
  entity: Entity
): HydratedContactResponse['contact'] {
  const props = entity.properties || {};
  const firstName = firstString(props.first_name) || '';
  const lastName = firstString(props.last_name) || '';

  return {
    id: entity.id,
    firstName,
    lastName,
    displayName:
      firstString(props.display_name) || `${firstName} ${lastName}`.trim(),
    jobTitle: firstString(props.job_title, props.title),
    bio: firstString(props.bio),
    tags: props.tags || [],
    emails: mapRawEmails(entity, (props.emails || []) as RawEmail[]),
    phones: mapRawPhones(entity, (props.phones || []) as RawPhone[]),
    linkedin: firstString(props.linkedin_url, props.linkedin),
    twitter: firstString(props.twitter_handle, props.twitter),
    github: firstString(props.github),
    website: firstString(props.website),
    location: firstString(props.location),
    notes: firstString(props.notes),
    avatarUrl: firstString(props.avatar_url, props.avatar),
    confidence: props.confidence || undefined,
    source: firstString(props.source),
    createdAt: fallbackNow(entity.created_at),
    updatedAt: fallbackNow(entity.updated_at || entity.created_at),
  };
}

function companyDisplayName(
  companyEntity: Entity | null,
  companyProps: Record<string, unknown>
): string {
  return (
    firstString(companyEntity?.name, companyProps.name) || 'Unknown Company'
  );
}

function isCurrentFlag(value: unknown): boolean {
  return value === true || value === 1 || value === 'true';
}

function toEmploymentCompany(
  companyEntity: Entity | null
): EmploymentCompany | undefined {
  if (!companyEntity) {
    return undefined;
  }
  const companyProps = companyEntity.properties || {};
  return {
    id: companyEntity.id,
    name: companyDisplayName(companyEntity, companyProps),
    industry: firstString(companyProps.industry),
    description: firstString(companyProps.description),
    website: firstString(companyProps.website),
    location: firstString(companyProps.location, companyProps.headquarters),
  };
}

export function transformToEmployment(
  relation: Relation,
  companyEntity: Entity | null
): Employment {
  const relationProps = relation.properties || {};
  const companyProps = companyEntity?.properties || {};

  return {
    relationId: relation.id,
    companyId: firstString(relation.to_entity_id, companyEntity?.id) || '',
    companyName: companyDisplayName(companyEntity, companyProps),
    position: firstString(
      relationProps.title,
      relationProps.position,
      relationProps.job_title
    ),
    startDate: firstString(relationProps.start_date),
    endDate: firstString(relationProps.end_date),
    isCurrent: isCurrentFlag(relationProps.is_current),
    company: toEmploymentCompany(companyEntity),
  };
}

export function transformToNote(entity: Entity): ContactNote {
  const props = entity.properties || {};

  return {
    id: entity.id,
    content: props.content || '',
    title: props.title || undefined,
    createdAt: entity.created_at || new Date().toISOString(),
    createdBy: props.created_by || undefined,
  };
}

export function toLastInteraction(entity: Entity): LastInteraction {
  const props = entity.properties || {};
  return {
    date: entity.created_at || null,
    type: entity.type as 'Note' | 'Meeting' | 'Call',
    summary:
      props.title ||
      props.subject ||
      (props.content ? props.content.substring(0, 100) : undefined),
  };
}

export function sortEmployment(a: Employment, b: Employment): number {
  if (a.isCurrent && !b.isCurrent) return -1;
  if (!a.isCurrent && b.isCurrent) return 1;
  const dateA = a.startDate ? new Date(a.startDate).getTime() : 0;
  const dateB = b.startDate ? new Date(b.startDate).getTime() : 0;
  return dateB - dateA;
}
