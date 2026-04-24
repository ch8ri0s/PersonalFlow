// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Hydration Service
 *
 * Provides batch hydration of contact entities with their related emails, phones,
 * and company information.
 *
 * In the Knowledge Graph architecture, emails and phones are stored as separate
 * entities connected via `has_email` and `has_phone` relations. Company relationships
 * are stored via `works_at` relations. This service fetches these relations and
 * populates the emails/phones arrays and company info in contact properties for
 * accurate duplicate detection, display, and other operations.
 *
 * RESPONSIBILITIES:
 * 1. Batch hydration of contacts with emails, phones, and company
 * 2. Single contact hydration
 * 3. Provides typed email/phone/company structures for consistent data access
 *
 * USAGE:
 * - Used by DuplicateReviewService for accurate duplicate detection
 * - Used by contact list views for complete contact display
 * - Used by transformers for frontend data preparation
 * - Used by ContactDetail page to show linked company
 *
 * @module ContactHydrationService
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../../../types/kg';
import { logger } from '../../../utils/logger';

/**
 * Hydrated email structure
 */
export interface HydratedEmail {
  id: string;
  address: string;
  is_primary: boolean;
  type: string;
}

/**
 * Hydrated phone structure
 */
export interface HydratedPhone {
  id: string;
  number: string;
  is_primary: boolean;
  type: string;
  /** ISO-3166 country, intrinsic to the phone number. */
  country?: string;
}

/**
 * Hydrated company structure
 */
export interface HydratedCompany {
  id: string;
  name: string;
  position?: string;
  is_current: boolean;
}

/**
 * Hydrated meeting ID structure
 */
export interface HydratedMeetingId {
  entity_id: string;
  meeting_id: string;
  platform: string;
  is_primary: boolean;
}

/**
 * Map of contact ID to hydrated relations
 */
export interface ContactRelationsMap {
  emails: HydratedEmail[];
  phones: HydratedPhone[];
  company?: HydratedCompany;
  meeting_ids: HydratedMeetingId[];
}

/**
 * Options for hydration
 */
export interface HydrationOptions {
  /** Include emails in hydration (default: true) */
  includeEmails?: boolean;
  /** Include phones in hydration (default: true) */
  includePhones?: boolean;
  /** Include company in hydration (default: true) */
  includeCompany?: boolean;
  /** Include meeting IDs in hydration (default: true) */
  includeMeetingIds?: boolean;
  /** Gracefully handle errors by returning original entities (default: true) */
  gracefulFallback?: boolean;
}

/**
 * Row type for the hydration query result
 */
interface HydrationRow {
  contact_id: string;
  relation_type: string;
  relation_properties: string | null;
  entity_id: string;
  entity_name: string | null;
  entity_properties: string | null;
}

/**
 * Contact Hydration Service
 *
 * Batch hydration of contacts with their related emails and phones
 */
export class ContactHydrationService extends BaseService {
  constructor(db: IDatabaseAccess) {
    super('ContactHydrationService', db as any);
  }

  /**
   * Initialize service - required by BaseService
   */
  protected async initializeService(): Promise<void> {
    logger.debug('ContactHydrationService initialized');
  }

  /**
   * Hydrate contacts with their related emails and phones
   *
   * This method fetches all email and phone relations for the given contacts
   * in a single batch query and merges them into the contact properties.
   *
   * @param contacts - Array of contact entities to hydrate
   * @param options - Hydration options
   * @returns ServiceResult with hydrated contacts
   */
  async hydrateContacts(
    contacts: Entity[],
    options: HydrationOptions = {}
  ): Promise<ServiceResult<Entity[]>> {
    const {
      includeEmails = true,
      includePhones = true,
      includeCompany = true,
      includeMeetingIds = true,
      gracefulFallback = true,
    } = options;

    if (contacts.length === 0) {
      return { success: true, data: contacts };
    }

    // If nothing requested, return original
    if (
      !includeEmails &&
      !includePhones &&
      !includeCompany &&
      !includeMeetingIds
    ) {
      return { success: true, data: contacts };
    }

    try {
      const contactIds = contacts.map((c) => c.id);
      const relationsMap = await this.fetchContactRelations(
        contactIds,
        includeEmails,
        includePhones,
        includeCompany,
        includeMeetingIds
      );

      // Merge relations into contact properties
      const hydratedContacts = contacts.map((contact) => {
        const relations = relationsMap.get(contact.id);
        if (!relations) return contact;

        // Ensure properties is an object (may be JSON string from database)
        const existingProps =
          typeof contact.properties === 'string'
            ? this.safeParseJson(contact.properties, {})
            : contact.properties || {};

        return {
          ...contact,
          properties: {
            ...existingProps,
            ...(includeEmails && relations.emails.length > 0
              ? { emails: relations.emails }
              : {}),
            ...(includePhones && relations.phones.length > 0
              ? { phones: relations.phones }
              : {}),
            ...(includeCompany && relations.company
              ? {
                  company_id: relations.company.id,
                  company: relations.company.name,
                  current_position: relations.company.position,
                }
              : {}),
            ...(includeMeetingIds && relations.meeting_ids.length > 0
              ? { meeting_ids: relations.meeting_ids }
              : {}),
          },
        };
      });

      logger.debug('Hydrated contacts with relations', {
        totalContacts: hydratedContacts.length,
        withEmails: hydratedContacts.filter(
          (c) => c.properties?.emails?.length > 0
        ).length,
        withPhones: hydratedContacts.filter(
          (c) => c.properties?.phones?.length > 0
        ).length,
        withCompany: hydratedContacts.filter((c) => c.properties?.company_id)
          .length,
        withMeetingIds: hydratedContacts.filter(
          (c) => c.properties?.meeting_ids?.length > 0
        ).length,
      });

      return { success: true, data: hydratedContacts };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      logger.warn('Failed to hydrate contacts with relations', {
        error: errorMessage,
        contactCount: contacts.length,
        gracefulFallback,
      });

      if (gracefulFallback) {
        // Return original contacts without hydration
        return { success: true, data: contacts };
      }

      return {
        success: false,
        error: `Failed to hydrate contacts: ${errorMessage}`,
        data: undefined,
      };
    }
  }

  /**
   * Hydrate a single contact with its related emails and phones
   *
   * @param contact - Contact entity to hydrate
   * @param options - Hydration options
   * @returns ServiceResult with hydrated contact
   */
  async hydrateContact(
    contact: Entity,
    options: HydrationOptions = {}
  ): Promise<ServiceResult<Entity>> {
    const result = await this.hydrateContacts([contact], options);
    if (!result.success || !result.data) {
      return {
        success: false,
        error: result.error || 'Failed to hydrate contact',
        data: undefined,
      };
    }
    return { success: true, data: result.data[0] };
  }

  /**
   * Get contact relations without merging them into the contact entity
   *
   * @param contactIds - Array of contact IDs to fetch relations for
   * @returns ServiceResult with map of contact ID to relations
   */
  async getContactRelations(
    contactIds: string[]
  ): Promise<ServiceResult<Map<string, ContactRelationsMap>>> {
    if (contactIds.length === 0) {
      return { success: true, data: new Map() };
    }

    try {
      const relationsMap = await this.fetchContactRelations(
        contactIds,
        true,
        true,
        true,
        true
      );
      return { success: true, data: relationsMap };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to get contact relations', {
        error: errorMessage,
        contactCount: contactIds.length,
      });
      return {
        success: false,
        error: `Failed to get contact relations: ${errorMessage}`,
        data: undefined,
      };
    }
  }

  /**
   * Fetch contact relations from database
   *
   * @param contactIds - Array of contact IDs
   * @param includeEmails - Whether to fetch email relations
   * @param includePhones - Whether to fetch phone relations
   * @param includeCompany - Whether to fetch company relations
   * @param includeMeetingIds - Whether to fetch meeting ID relations
   * @returns Map of contact ID to relations
   */
  private async fetchContactRelations(
    contactIds: string[],
    includeEmails: boolean,
    includePhones: boolean,
    includeCompany: boolean = true,
    includeMeetingIds: boolean = true
  ): Promise<Map<string, ContactRelationsMap>> {
    // Build relation type filter
    const relationTypes: string[] = [];
    if (includeEmails) relationTypes.push("'has_email'");
    if (includePhones) relationTypes.push("'has_phone'");
    if (includeCompany) relationTypes.push("'works_at'");
    if (includeMeetingIds) relationTypes.push("'has_meeting_id'");

    if (relationTypes.length === 0) {
      return new Map();
    }

    // Build query with proper placeholders
    const placeholders = contactIds.map(() => '?').join(',');
    const sql = `
      SELECT
        r.from_entity_id as contact_id,
        r.relation_type,
        r.properties as relation_properties,
        e.id as entity_id,
        e.name as entity_name,
        e.properties as entity_properties
      FROM relations r
      INNER JOIN entities e ON r.to_entity_id = e.id
      WHERE r.from_entity_id IN (${placeholders})
        AND r.relation_type IN (${relationTypes.join(',')})
        AND r.deleted_at IS NULL
        AND e.is_current = 1
        AND e.deleted_at IS NULL
      ORDER BY r.from_entity_id, r.relation_type, r.created_at DESC
    `;

    const rows = await this.executeRawQuery<HydrationRow>(sql, contactIds);

    // Build lookup map
    const relationMap = new Map<string, ContactRelationsMap>();

    for (const row of rows) {
      if (!relationMap.has(row.contact_id)) {
        relationMap.set(row.contact_id, {
          emails: [],
          phones: [],
          meeting_ids: [],
        });
      }
      const contactRelations = relationMap.get(row.contact_id)!;
      this.processRelationRow(row, contactRelations);
    }

    return relationMap;
  }

  /**
   * Process a single relation row and add to contact relations
   */
  private processRelationRow(
    row: HydrationRow,
    contactRelations: ContactRelationsMap
  ): void {
    const entityProps = this.safeParseJson(row.entity_properties, {});
    const relationProps = this.safeParseJson(row.relation_properties, {});

    switch (row.relation_type) {
      case 'has_email':
        this.processEmailRelation(
          row,
          entityProps,
          relationProps,
          contactRelations
        );
        break;
      case 'has_phone':
        this.processPhoneRelation(
          row,
          entityProps,
          relationProps,
          contactRelations
        );
        break;
      case 'has_meeting_id':
        this.processMeetingRelation(
          row,
          entityProps,
          relationProps,
          contactRelations
        );
        break;
      case 'works_at':
        this.processCompanyRelation(
          row,
          entityProps,
          relationProps,
          contactRelations
        );
        break;
    }
  }

  /**
   * Process email (has_email) relation
   */
  private processEmailRelation(
    row: HydrationRow,
    entityProps: Record<string, unknown>,
    relationProps: Record<string, unknown>,
    contactRelations: ContactRelationsMap
  ): void {
    contactRelations.emails.push({
      id: row.entity_id,
      address: (entityProps.address || '') as string,
      is_primary: (relationProps.is_primary || false) as boolean,
      type: (relationProps.type || 'work') as string,
    });
  }

  /**
   * Process phone (has_phone) relation
   */
  private processPhoneRelation(
    row: HydrationRow,
    entityProps: Record<string, unknown>,
    relationProps: Record<string, unknown>,
    contactRelations: ContactRelationsMap
  ): void {
    contactRelations.phones.push({
      id: row.entity_id,
      number: (entityProps.number || '') as string,
      is_primary: (relationProps.is_primary || false) as boolean,
      type: (relationProps.type || 'mobile') as string,
      country: (entityProps.country ||
        entityProps.country_code ||
        undefined) as string | undefined,
    });
  }

  /**
   * Process meeting ID (has_meeting_id) relation
   */
  private processMeetingRelation(
    row: HydrationRow,
    entityProps: Record<string, unknown>,
    relationProps: Record<string, unknown>,
    contactRelations: ContactRelationsMap
  ): void {
    contactRelations.meeting_ids.push({
      entity_id: row.entity_id,
      meeting_id: (entityProps.meeting_id || entityProps.value || '') as string,
      platform: (relationProps.platform ||
        entityProps.platform ||
        'other') as string,
      is_primary: (relationProps.is_primary || false) as boolean,
    });
  }

  /**
   * Process company (works_at) relation
   */
  private processCompanyRelation(
    row: HydrationRow,
    entityProps: Record<string, unknown>,
    relationProps: Record<string, unknown>,
    contactRelations: ContactRelationsMap
  ): void {
    // Only set company if is_current (most recent current employment)
    const isCurrent =
      relationProps.is_current === true ||
      relationProps.is_current === 'true' ||
      relationProps.is_current === 1;
    if (isCurrent && !contactRelations.company) {
      contactRelations.company = {
        id: row.entity_id,
        name: (row.entity_name || entityProps.name || '') as string,
        position: (relationProps.position || relationProps.job_title) as
          | string
          | undefined,
        is_current: true,
      };
    }
  }

  /**
   * Execute raw SQL query
   */
  private async executeRawQuery<R>(sql: string, params: any[]): Promise<R[]> {
    if (!this.db?.db?.prepare) {
      throw new Error('Database not available');
    }
    const stmt = this.db.db.prepare(sql);
    return stmt.all(...params) as R[];
  }

  /**
   * Safely parse JSON string
   */
  private safeParseJson(
    jsonStr: string | null,
    defaultValue: Record<string, any>
  ): Record<string, any> {
    if (!jsonStr) return defaultValue;
    try {
      return JSON.parse(jsonStr);
    } catch {
      return defaultValue;
    }
  }
}
