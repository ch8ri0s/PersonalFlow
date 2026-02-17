/**
 * ExportService - Export contacts to vCard and CSV formats
 *
 * Story 6-7: Export Contact Graph
 * Supports vCard 4.0 (RFC 6350) and CSV with field selection.
 * Uses chunked processing for large exports with progress callbacks.
 */
import { promises as fsPromises } from 'fs';
import { BaseService } from '../../BaseService';
import type { ServiceResult, DatabaseService } from '../../../types/services';
import type { Relation } from '../RelationshipService.types';
import type { EntityServiceFacade } from '../EntityServiceFacade';
import type { RelationshipServiceFacade } from '../RelationshipServiceFacade';
import { logger } from '../../../utils/logger';
import { safeExecute } from '../../../utils/modernErrorHandling';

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

/** Batch size for chunked processing */
const BATCH_SIZE = 50;

export class ExportService extends BaseService {
  constructor(
    db: DatabaseService,
    private entityService: EntityServiceFacade,
    private relationshipService: RelationshipServiceFacade
  ) {
    super('ExportService', db);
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

        this.reportProgress(onProgress, 0, contacts.length, 'processing');
        const vcardContent = contacts
          .map((c) => this.contactToVCard(c))
          .join('\n');

        this.reportProgress(onProgress, contacts.length, contacts.length, 'writing');
        await fsPromises.writeFile(outputPath, vcardContent, 'utf-8');

        logger.info(`Exported ${contacts.length} contacts to vCard`, { outputPath });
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

        this.reportProgress(onProgress, 0, contacts.length, 'processing');
        const csvContent = this.buildCsvContent(contacts, fields);

        this.reportProgress(onProgress, contacts.length, contacts.length, 'writing');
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
    const results: ContactExportData[] = [];
    const total = contactIds.length;

    for (let i = 0; i < total; i += BATCH_SIZE) {
      const batchIds = contactIds.slice(i, i + BATCH_SIZE);
      const batchResults = await this.fetchBatch(batchIds);
      results.push(...batchResults);
      this.reportProgress(onProgress, Math.min(i + BATCH_SIZE, total), total, 'fetching');
    }

    return results;
  }

  /**
   * Fetch a batch of contacts with their related entities
   */
  private async fetchBatch(ids: string[]): Promise<ContactExportData[]> {
    const dataArray = await Promise.all(ids.map((id) => this.assembleContactData(id)));
    return dataArray.filter((data): data is ContactExportData => data !== null);
  }

  /**
   * Assemble full contact data by traversing KG relationships
   */
  private async assembleContactData(contactId: string): Promise<ContactExportData | null> {
    const entityResult = await this.entityService.getEntity(contactId);
    if (!entityResult.success || !entityResult.data) return null;

    const entity = entityResult.data;
    if (entity.type !== 'Contact') return null;

    const relations = await this.getContactRelations(contactId);

    return {
      id: entity.id,
      first_name: entity.properties?.first_name || '',
      last_name: entity.properties?.last_name || '',
      bio: entity.properties?.bio || '',
      emails: await this.resolveRelatedEntities(relations, 'has_email'),
      phones: await this.resolveRelatedEntities(relations, 'has_phone'),
      companies: await this.resolveCompanyRelations(relations),
      social_profiles: await this.resolveRelatedEntities(relations, 'has_social_profile'),
      created_at: entity.created_at || '',
      updated_at: entity.updated_at || '',
    };
  }

  /**
   * Get all relations for a contact
   */
  private async getContactRelations(contactId: string): Promise<Relation[]> {
    const result = await this.relationshipService.getEntityRelations(contactId, 'both');
    if (!result.success || !result.data) return [];
    // Filter for current relations only
    return result.data.filter((r) => r.is_current !== false);
  }

  /**
   * Resolve related entities (emails, phones, social profiles) from relations
   */
  private async resolveRelatedEntities(
    relations: Relation[],
    relationType: string
  ): Promise<Array<{ value: string; type: string }>> {
    const filtered = relations.filter((r) => r.relation_type === relationType);

    const entityResults = await Promise.all(
      filtered.map((rel) => this.entityService.getEntity(rel.to_entity_id))
    );

    return entityResults
      .filter((result) => result.success && result.data)
      .map((result) => {
        const props = result.data!.properties || {};
        return {
          value: props.value || props.email || props.phone || result.data!.name || '',
          type: props.type || 'other',
        };
      });
  }

  /**
   * Resolve company relations (works_at)
   */
  private async resolveCompanyRelations(
    relations: Relation[]
  ): Promise<Array<{ name: string; job_title: string; is_current: boolean }>> {
    const worksAt = relations.filter((r) => r.relation_type === 'works_at');

    const entityResults = await Promise.all(
      worksAt.map((rel) => this.entityService.getEntity(rel.to_entity_id))
    );

    return entityResults
      .map((result, index) => {
        if (!result.success || !result.data) return null;
        return {
          name: result.data.name || result.data.properties?.name || '',
          job_title: worksAt[index].properties?.job_title || '',
          is_current: worksAt[index].is_current !== false,
        };
      })
      .filter((item): item is { name: string; job_title: string; is_current: boolean } => item !== null);
  }

  /**
   * Convert ContactExportData to vCard 4.0 string (RFC 6350)
   */
  private contactToVCard(contact: ContactExportData): string {
    const lines: string[] = ['BEGIN:VCARD', 'VERSION:4.0'];

    // FN (formatted name) - REQUIRED in vCard 4.0
    const fullName = [contact.first_name, contact.last_name].filter(Boolean).join(' ');
    lines.push(`FN:${this.escapeVCardValue(fullName || 'Unknown')}`);

    // N (structured name)
    lines.push(
      `N:${this.escapeVCardValue(contact.last_name)};${this.escapeVCardValue(contact.first_name)};;;`
    );

    // EMAIL
    for (const email of contact.emails) {
      const typeParam = email.type && email.type !== 'other' ? `;TYPE=${email.type.toUpperCase()}` : '';
      lines.push(`EMAIL${typeParam}:${this.escapeVCardValue(email.value)}`);
    }

    // TEL
    for (const phone of contact.phones) {
      const typeParam = phone.type && phone.type !== 'other' ? `;TYPE=${phone.type.toUpperCase()}` : '';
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
      .replace(/\\/g, '\\\\')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;')
      .replace(/\n/g, '\\n');
  }

  /**
   * Format timestamp for vCard REV field
   */
  private formatVCardTimestamp(timestamp: string): string {
    try {
      const date = new Date(timestamp);
      return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    } catch {
      return timestamp;
    }
  }

  /**
   * Build CSV content from contact data and selected fields
   */
  private buildCsvContent(contacts: ContactExportData[], fields: ExportableField[]): string {
    const headers = fields.map((f) => f.label);
    const lines: string[] = [headers.map((h) => this.escapeCsvValue(h)).join(',')];

    for (const contact of contacts) {
      const row = fields.map((field) => this.getFieldValue(contact, field.key));
      lines.push(row.map((v) => this.escapeCsvValue(v)).join(','));
    }

    return lines.join('\n');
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
   * Escape a value for CSV output with formula injection protection
   */
  private escapeCsvValue(value: string): string {
    // Protect against CSV formula injection (OWASP)
    if (value.length > 0 && /^[=+\-@\t\r]/.test(value)) {
      value = `'${value}`;
    }

    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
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
