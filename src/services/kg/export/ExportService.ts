// SPDX-License-Identifier: EUPL-1.2
/**
 * ExportService - Export contacts to vCard and CSV formats
 *
 * Story 6-7: Export Contact Graph
 * Supports vCard 4.0 (RFC 6350) and CSV with field selection.
 * Uses chunked processing for large exports with progress callbacks.
 */
import { promises as fsPromises } from 'node:fs';
import { DatabaseService as DatabaseBaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../EntityService.types';
import type { Relation } from '../RelationshipService.types';
import type { EntityServiceFacade } from '../EntityServiceFacade';
import type { RelationshipServiceFacade } from '../RelationshipServiceFacade';
import { logger } from '../../../utils/logger';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { escapeCsvValue } from '../../../utils/csvUtils';
import { isContact } from '../entityType';

/** Progress callback signature */
export type ExportProgressCallback = (progress: ExportProgress) => void;

/** Export progress info */
export interface ExportProgress {
  current: number;
  total: number;
  percentage: number;
  phase: 'fetching' | 'processing' | 'writing';
}

/** Exportable field descriptor */
export interface ExportableField {
  key: string;
  label: string;
  category: 'basic' | 'contact' | 'employment' | 'metadata';
}

/** Contact data assembled from KG for export */
interface ContactExportData {
  id: string;
  first_name: string;
  last_name: string;
  bio: string;
  emails: Array<{ value: string; type: string }>;
  phones: Array<{ value: string; type: string }>;
  companies: Array<{ name: string; job_title: string; is_current: boolean }>;
  social_profiles: Array<{ value: string; type: string }>;
  created_at: string;
  updated_at: string;
}

/**
 * Read the job title from a `works_at` relation's properties.
 *
 * The canonical writer (CompanyRelationManager) stores the title under
 * `properties.title`; legacy writers used `position`
 * (RelationshipHelperService) or `job_title` (LinkedIn/Apple importers).
 * Uses `||` (not `??`) so the canonical writer's empty-string `title`
 * falls through to the legacy keys on pre-migration rows.
 */
function readWorksAtTitle(props: Record<string, any> | undefined): string {
  return props?.title || props?.position || props?.job_title || '';
}

/**
 * Employment currency for a `works_at` relation.
 *
 * Currency lives in the relation PROPERTIES (`properties.is_current` —
 * canonical per src/services/kg/CLAUDE.md). The row-level `is_current`
 * flag is the soft-delete axis and is only used as a filter upstream
 * (fetchBatch). A missing property means "current" so legacy rows
 * written without the key keep exporting.
 */
function isEmploymentCurrent(props: Record<string, any> | undefined): boolean {
  const value = props?.is_current;
  return value !== false && value !== 0 && value !== 'false';
}

/** Batch size for chunked processing */
const BATCH_SIZE = 50;

/** Maximum contacts to fetch when exporting all */
const MAX_EXPORT_ALL = 100000;

/**
 * UTF-8 Byte Order Mark.
 * Prepended to CSV output so Excel correctly detects UTF-8 encoding.
 * See Story 10.2 AC #7.
 */
const UTF8_BOM = '\uFEFF';

export class ExportService extends DatabaseBaseService {
  constructor(
    db: IDatabaseAccess,
    private readonly entityService: EntityServiceFacade,
    private readonly relationshipService: RelationshipServiceFacade
  ) {
    super('ExportService', db as any);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /**
   * Get the list of exportable fields for CSV field selection
   */
  getExportableFields(): ExportableField[] {
    return [
      { key: 'first_name', label: 'First Name', category: 'basic' },
      { key: 'last_name', label: 'Last Name', category: 'basic' },
      { key: 'bio', label: 'Bio', category: 'basic' },
      { key: 'email', label: 'Email', category: 'contact' },
      { key: 'phone', label: 'Phone', category: 'contact' },
      { key: 'company', label: 'Company', category: 'employment' },
      { key: 'job_title', label: 'Job Title', category: 'employment' },
      { key: 'social_profile', label: 'Social Profile', category: 'contact' },
      { key: 'created_at', label: 'Created At', category: 'metadata' },
      { key: 'updated_at', label: 'Updated At', category: 'metadata' },
    ];
  }

  /**
   * Export contacts to vCard 4.0 format (RFC 6350)
   */
  async exportToVCard(
    contactIds: string[],
    outputPath: string,
    onProgress?: ExportProgressCallback
  ): Promise<ServiceResult<{ path: string; count: number }>> {
    return safeExecute(
      async () => {
        const contacts = await this.fetchContactData(contactIds, onProgress);

        // Reject zero-contact exports so the UI shows a real error instead of
        // a misleading "Exported 0 contact(s)" success. Story 10.2 P6.
        if (contacts.length === 0) {
          throw new Error('No contacts found to export');
        }

        this.reportProgress(onProgress, 0, contacts.length, 'processing');
        const vcardContent = contacts
          .map((c) => this.contactToVCard(c))
          .join('\n');

        this.reportProgress(
          onProgress,
          contacts.length,
          contacts.length,
          'writing'
        );
        await fsPromises.writeFile(outputPath, vcardContent, 'utf-8');

        logger.info(`Exported ${contacts.length} contacts to vCard`, {
          outputPath,
        });
        return { path: outputPath, count: contacts.length };
      },
      { service: this.serviceName, operation: 'exportToVCard' }
    );
  }

  /**
   * Export contacts to CSV format with selected fields
   */
  async exportToCsv(
    contactIds: string[],
    selectedFields: string[],
    outputPath: string,
    onProgress?: ExportProgressCallback
  ): Promise<ServiceResult<{ path: string; count: number }>> {
    return safeExecute(
      async () => {
        const allFields = this.getExportableFields();
        const fields = allFields.filter((f) => selectedFields.includes(f.key));
        if (fields.length === 0) {
          throw new Error('No valid fields selected for export');
        }

        const contacts = await this.fetchContactData(contactIds, onProgress);

        // Reject zero-contact exports so the UI shows a real error instead of
        // writing a header-only file with count=0. Story 10.2 P6.
        if (contacts.length === 0) {
          throw new Error('No contacts found to export');
        }

        this.reportProgress(onProgress, 0, contacts.length, 'processing');
        const csvContent = this.buildCsvContent(contacts, fields);

        this.reportProgress(
          onProgress,
          contacts.length,
          contacts.length,
          'writing'
        );
        await fsPromises.writeFile(outputPath, csvContent, 'utf-8');

        logger.info(`Exported ${contacts.length} contacts to CSV`, {
          outputPath,
          fieldCount: fields.length,
        });
        return { path: outputPath, count: contacts.length };
      },
      { service: this.serviceName, operation: 'exportToCsv' }
    );
  }

  // ==================== Private Helpers ====================

  /**
   * Fetch contact data from the KG in batches
   */
  private async fetchContactData(
    contactIds: string[],
    onProgress?: ExportProgressCallback
  ): Promise<ContactExportData[]> {
    // Empty array means "export all contacts" — fetch IDs via entity service
    let ids = contactIds;
    if (ids.length === 0) {
      const allResult = await this.entityService.queryEntities(
        { type: 'Contact' },
        { limit: MAX_EXPORT_ALL }
      );
      if (allResult.success && allResult.data) {
        ids = allResult.data.entities.map((e: Entity) => e.id);
      }
      if (ids.length === 0) {
        logger.warn('Export: no contacts found to export');
      }
    }

    const results: ContactExportData[] = [];
    const total = ids.length;

    for (let i = 0; i < total; i += BATCH_SIZE) {
      const batchIds = ids.slice(i, i + BATCH_SIZE);
      const batchResults = await this.fetchBatch(batchIds);
      results.push(...batchResults);
      this.reportProgress(
        onProgress,
        Math.min(i + BATCH_SIZE, total),
        total,
        'fetching'
      );
    }

    return results;
  }

  /**
   * Fetch a batch of contacts with their related entities using batch operations.
   * Uses batchGet and getBatchRelationships to avoid N+1 query patterns.
   */
  private async fetchBatch(ids: string[]): Promise<ContactExportData[]> {
    // Batch fetch all contact entities in one query
    const batchResult = await this.entityService.batchGet(ids);
    if (!batchResult.success || !batchResult.data) return [];

    const contacts = batchResult.data.filter((e: Entity) => isContact(e));
    if (contacts.length === 0) return [];

    const contactIds = contacts.map((c: Entity) => c.id);

    // Batch fetch all relations for all contacts in one query
    const relationsResult =
      await this.relationshipService.getBatchRelationships(contactIds);
    const relationsMap: Record<string, Relation[]> =
      relationsResult.success && relationsResult.data
        ? relationsResult.data
        : {};

    // Collect all related entity IDs from all contacts' relations
    const allRelatedIds = new Set<string>();
    for (const contactId of contactIds) {
      const relations = (relationsMap[contactId] || []).filter(
        (r: Relation) => r.is_current !== false
      );
      for (const rel of relations) {
        allRelatedIds.add(rel.to_entity_id);
      }
    }

    // Batch fetch all related entities in one query
    const relatedEntitiesMap = new Map<string, Entity>();
    if (allRelatedIds.size > 0) {
      const relatedResult = await this.entityService.batchGet(
        Array.from(allRelatedIds)
      );
      if (relatedResult.success && relatedResult.data) {
        for (const entity of relatedResult.data) {
          relatedEntitiesMap.set(entity.id, entity);
        }
      }
    }

    // Assemble contact data from the pre-fetched data
    return contacts.map((entity: Entity) => {
      const relations = (relationsMap[entity.id] || []).filter(
        (r: Relation) => r.is_current !== false
      );
      return this.assembleFromPrefetched(entity, relations, relatedEntitiesMap);
    });
  }

  /**
   * Assemble ContactExportData from pre-fetched entities and relations.
   */
  private assembleFromPrefetched(
    entity: Entity,
    relations: Relation[],
    entityMap: Map<string, Entity>
  ): ContactExportData {
    const resolveEntities = (
      relationType: string
    ): Array<{ value: string; type: string }> => {
      // Sort primary values first so they appear at the head of the
      // semicolon-joined CSV field. Stable sort preserves DB order for ties.
      // Story 10.2 W1.
      const matching = relations
        .filter((r) => r.relation_type === relationType)
        .slice()
        .sort((a, b) => {
          const aPrimary = a.properties?.is_primary === true ? 1 : 0;
          const bPrimary = b.properties?.is_primary === true ? 1 : 0;
          return bPrimary - aPrimary;
        });

      return matching
        .map((rel) => {
          const related = entityMap.get(rel.to_entity_id);
          if (!related) return null;
          const props = related.properties || {};
          return {
            value:
              props.value || props.email || props.phone || related.name || '',
            type: props.type || 'other',
          };
        })
        .filter(
          (item): item is { value: string; type: string } => item !== null
        );
    };

    const resolveCompanies = (): Array<{
      name: string;
      job_title: string;
      is_current: boolean;
    }> => {
      // Stable sort primaries first so multi-company contacts export the
      // primary company consistently, matching email/phone/social ordering.
      // Story 10.2 P8.
      return relations
        .filter((r) => r.relation_type === 'works_at')
        .slice()
        .sort((a, b) => {
          const aPrimary = a.properties?.is_primary === true ? 1 : 0;
          const bPrimary = b.properties?.is_primary === true ? 1 : 0;
          return bPrimary - aPrimary;
        })
        .map((rel) => {
          const related = entityMap.get(rel.to_entity_id);
          if (!related) return null;
          return {
            name: related.name || related.properties?.name || '',
            // Fix (export-drift train): read the canonical `title` key (with
            // legacy fallbacks) and derive currency from relation PROPERTIES,
            // not the row soft-delete flag.
            job_title: readWorksAtTitle(rel.properties),
            is_current: isEmploymentCurrent(rel.properties),
          };
        })
        .filter(
          (
            item
          ): item is { name: string; job_title: string; is_current: boolean } =>
            item !== null
        );
    };

    return {
      id: entity.id,
      first_name: entity.properties?.first_name || '',
      last_name: entity.properties?.last_name || '',
      bio: entity.properties?.bio || '',
      emails: resolveEntities('has_email'),
      phones: resolveEntities('has_phone'),
      companies: resolveCompanies(),
      social_profiles: resolveEntities('has_social_profile'),
      created_at: entity.created_at || '',
      updated_at: entity.updated_at || '',
    };
  }

  /**
   * Convert ContactExportData to vCard 4.0 string (RFC 6350)
   */
  private contactToVCard(contact: ContactExportData): string {
    const lines: string[] = ['BEGIN:VCARD', 'VERSION:4.0'];

    // FN (formatted name) - REQUIRED in vCard 4.0
    const fullName = [contact.first_name, contact.last_name]
      .filter(Boolean)
      .join(' ');
    lines.push(`FN:${this.escapeVCardValue(fullName || 'Unknown')}`);

    // N (structured name)
    lines.push(
      `N:${this.escapeVCardValue(contact.last_name)};${this.escapeVCardValue(contact.first_name)};;;`
    );

    // EMAIL
    for (const email of contact.emails) {
      const typeParam =
        email.type && email.type !== 'other'
          ? `;TYPE=${email.type.toUpperCase()}`
          : '';
      lines.push(`EMAIL${typeParam}:${this.escapeVCardValue(email.value)}`);
    }

    // TEL
    for (const phone of contact.phones) {
      const typeParam =
        phone.type && phone.type !== 'other'
          ? `;TYPE=${phone.type.toUpperCase()}`
          : '';
      lines.push(`TEL${typeParam}:${this.escapeVCardValue(phone.value)}`);
    }

    // ORG and TITLE (current company)
    const currentCompany = contact.companies.find((c) => c.is_current);
    if (currentCompany) {
      lines.push(`ORG:${this.escapeVCardValue(currentCompany.name)}`);
      if (currentCompany.job_title) {
        lines.push(`TITLE:${this.escapeVCardValue(currentCompany.job_title)}`);
      }
    }

    // NOTE (bio)
    if (contact.bio) {
      lines.push(`NOTE:${this.escapeVCardValue(contact.bio)}`);
    }

    // REV (last modified)
    if (contact.updated_at) {
      lines.push(`REV:${this.formatVCardTimestamp(contact.updated_at)}`);
    }

    lines.push('END:VCARD');
    return lines.join('\r\n');
  }

  /**
   * Escape special characters for vCard values
   */
  private escapeVCardValue(value: string): string {
    return value
      .replaceAll('\\', '\\\\')
      .replaceAll(',', String.raw`\,`)
      .replaceAll(';', String.raw`\;`)
      .replaceAll('\n', String.raw`\n`);
  }

  /**
   * Format timestamp for vCard REV field
   */
  private formatVCardTimestamp(timestamp: string): string {
    try {
      const date = new Date(timestamp);
      return date
        .toISOString()
        .replaceAll(/[-:]/g, '')
        .replace(/\.\d{3}/, '');
    } catch {
      return timestamp;
    }
  }

  /**
   * Build CSV content from contact data and selected fields
   */
  private buildCsvContent(
    contacts: ContactExportData[],
    fields: ExportableField[]
  ): string {
    const headers = fields.map((f) => f.label);
    const lines: string[] = [headers.map((h) => escapeCsvValue(h)).join(',')];

    for (const contact of contacts) {
      const row = fields.map((field) => this.getFieldValue(contact, field.key));
      lines.push(row.map((v) => escapeCsvValue(v)).join(','));
    }

    // Prepend UTF-8 BOM so Excel recognizes the file as UTF-8 encoded.
    // Use \r\n line endings for broader spreadsheet compatibility.
    return UTF8_BOM + lines.join('\r\n');
  }

  /**
   * Get a field value from contact data for CSV export
   */
  private getFieldValue(contact: ContactExportData, fieldKey: string): string {
    switch (fieldKey) {
      case 'first_name':
        return contact.first_name;
      case 'last_name':
        return contact.last_name;
      case 'bio':
        return contact.bio;
      case 'email':
        return contact.emails.map((e) => e.value).join('; ');
      case 'phone':
        return contact.phones.map((p) => p.value).join('; ');
      case 'company': {
        const current = contact.companies.find((c) => c.is_current);
        return current?.name || '';
      }
      case 'job_title': {
        const currentCo = contact.companies.find((c) => c.is_current);
        return currentCo?.job_title || '';
      }
      case 'social_profile':
        return contact.social_profiles.map((s) => s.value).join('; ');
      case 'created_at':
        return contact.created_at;
      case 'updated_at':
        return contact.updated_at;
      default:
        return '';
    }
  }

  /**
   * Report progress via callback
   */
  private reportProgress(
    onProgress: ExportProgressCallback | undefined,
    current: number,
    total: number,
    phase: ExportProgress['phase']
  ): void {
    if (onProgress) {
      onProgress({
        current,
        total,
        percentage: total > 0 ? Math.round((current / total) * 100) : 0,
        phase,
      });
    }
  }
}
