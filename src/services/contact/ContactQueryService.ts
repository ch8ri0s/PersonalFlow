/**
 * ContactQueryService - Advanced querying and filtering for contacts
 *
 * Part of the decomposed ContactService architecture.
 * Handles complex queries, filtering, and search operations.
 * Extends DatabaseTransactionMixin for standardized transaction management.
 */

import { logger } from '../../utils/logger';
import { Contact } from '../../types/database';
import { ServiceResult, ContactFilter } from '../../types/services';
import { DatabaseService } from '../../types/services';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { ContactSearchService } from './ContactSearchService';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { executeWithServiceInit } from '../../utils/serviceDecorators';

/**
 * Query service for advanced contact searching and filtering
 */
export class ContactQueryService extends DatabaseTransactionMixin {
  private initialized = false;
  private searchService: ContactSearchService;

  constructor(db: DatabaseService) {
    super(db);
    this.searchService = new ContactSearchService(db);
  }

  async initialize(): Promise<void> {
    if (!this.initialized) {
      this.initialized = true;
      logger.info('ContactQueryService initialized');
    }
  }

  async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  /**
   * Search contacts using search service delegation
   */
  async search(query: string, filters?: ContactFilter): Promise<ServiceResult<Contact[]>> {
    try {
      await this.ensureInitialized();
      const results = await this.searchService.search(query);
      return ServiceResultBuilder.success(results);
    } catch (error) {
      logger.error('Error searching contacts', { error, query });
      return ServiceResultBuilder.fromError(error, 'Failed to search contacts');
    }
  }

  /**
   * Get contacts by organization/company with efficient batch queries
   */
  async getByOrganization(company: string): Promise<ServiceResult<Contact[]>> {
    try {
      await this.ensureInitialized();

      if (!company) {
        return ServiceResultBuilder.success([]);
      }

      // In the modern schema, company relationships are stored in the employments table
      const contacts = await this.db.dbAll(`
        SELECT DISTINCT c.*
        FROM contacts c
        LEFT JOIN employments e ON c.id = e.contact_id
        LEFT JOIN companies comp ON e.company_id = comp.id
        WHERE comp.name LIKE ? OR c.notes LIKE ?
        ORDER BY c.last_name, c.first_name
      `, [`%${company}%`, `%${company}%`]);

      if (!contacts || contacts.length === 0) {
        return ServiceResultBuilder.success([]);
      }

      // PERFORMANCE OPTIMIZATION: Batch fetch all contact methods in single query
      const contactIds = contacts.map(c => c.id);
      const placeholders = contactIds.map(() => '?').join(',');

      const allMethods = await this.db.dbAll(`
        SELECT * FROM contact_methods
        WHERE contact_id IN (${placeholders})
        ORDER BY contact_id, is_primary DESC, created_at ASC
      `, contactIds);

      // Group methods by contact_id for efficient lookup
      const methodsByContactId = allMethods.reduce((acc, method) => {
        if (!acc[method.contact_id]) {
          acc[method.contact_id] = [];
        }
        acc[method.contact_id].push(method);
        return acc;
      }, {} as Record<string, any[]>);

      // Populate contact methods efficiently
      const populatedContacts = contacts.map(contact => {
        const methods = methodsByContactId[contact.id] || [];

        return {
          ...contact,
          emails: methods.filter((m: any) => m.method_type === 'email'),
          phones: methods.filter((m: any) => m.method_type === 'phone')
        };
      });

      return ServiceResultBuilder.success(populatedContacts);
    } catch (error) {
      logger.error('Error getting contacts by organization', { error, company });
      return ServiceResultBuilder.fromError(error, 'Failed to get contacts by organization');
    }
  }

  /**
   * Get contacts by user ID
   */
  async getByUser(userId: string): Promise<ServiceResult<Contact[]>> {
    try {
      await this.ensureInitialized();

      // In current implementation, there's no user_id field in contacts table
      // This is a placeholder for future user-based filtering
      // For now, return all contacts
      const contacts = await this.db.dbAll(`
        SELECT * FROM contacts
        ORDER BY last_name, first_name
      `);

      if (!contacts || contacts.length === 0) {
        return ServiceResultBuilder.success([]);
      }

      // Populate contact methods
      const populatedContacts = await this.populateContactMethods(contacts);
      return ServiceResultBuilder.success(populatedContacts);
    } catch (error) {
      logger.error('Error getting contacts by user', { userId, error });
      return ServiceResultBuilder.fromError(error, 'Failed to get contacts by user');
    }
  }

  /**
   * Get contacts by organization ID
   */
  async getByOrg(orgId: string): Promise<ServiceResult<Contact[]>> {
    // PERFORMANCE OPTIMIZATION: Eliminated duplicate error handling pattern
    return executeWithServiceInit(
      this,
      'ContactQueryService',
      'getByOrg',
      async () => {
        // In current implementation, there's no org_id field in contacts table
        // This is a placeholder for future organization-based filtering
        // For now, return all contacts
        const contacts = await this.db.dbAll(`
          SELECT * FROM contacts
          ORDER BY last_name, first_name
        `);

        if (!contacts || contacts.length === 0) {
          return ServiceResultBuilder.success([]);
        }

        const populatedContacts = await this.populateContactMethods(contacts);
        return ServiceResultBuilder.success(populatedContacts);
      }
    );
  }

  /**
   * Legacy search wrapper for backward compatibility
   */
  async searchContacts(query: string): Promise<ServiceResult<Contact[]>> {
    return await this.search(query);
  }

  /**
   * Get all contacts with filters
   */
  async getAll(filters?: ContactFilter): Promise<ServiceResult<Contact[]>> {
    try {
      await this.ensureInitialized();

      let query = 'SELECT * FROM contacts WHERE 1=1';
      const params: any[] = [];

      // Apply filters
      if (filters?.search) {
        query += ' AND (first_name LIKE ? OR last_name LIKE ? OR display_name LIKE ? OR notes LIKE ?)';
        const searchPattern = `%${filters.search}%`;
        params.push(searchPattern, searchPattern, searchPattern, searchPattern);
      }

      if (filters?.createdAfter) {
        query += ' AND created_at >= ?';
        params.push(filters.createdAfter.toISOString());
      }

      if (filters?.createdBefore) {
        query += ' AND created_at <= ?';
        params.push(filters.createdBefore.toISOString());
      }

      if (filters?.lastContactedAfter) {
        query += ' AND last_contacted_at >= ?';
        params.push(filters.lastContactedAfter.toISOString());
      }

      if (filters?.lastContactedBefore) {
        query += ' AND last_contacted_at <= ?';
        params.push(filters.lastContactedBefore.toISOString());
      }

      // Apply sorting
      const sortField = filters?.sortBy || filters?.sort || 'last_name, first_name';
      const sortOrder = filters?.sortOrder || filters?.order || 'ASC';
      query += ` ORDER BY ${sortField} ${sortOrder}`;

      // Apply pagination
      if (filters?.limit) {
        query += ` LIMIT ${Math.max(1, Math.min(filters.limit, 1000))}`;
      }

      if (filters?.offset) {
        query += ` OFFSET ${Math.max(0, filters.offset)}`;
      }

      const contacts = await this.db.dbAll(query, params);

      if (!contacts || contacts.length === 0) {
        return ServiceResultBuilder.success([]);
      }

      // Apply method-based filters if needed
      let filteredContacts = contacts;
      if (filters?.hasEmail || filters?.hasPhone) {
        const contactIds = contacts.map(c => c.id);
        const placeholders = contactIds.map(() => '?').join(',');

        const methods = await this.db.dbAll(`
          SELECT contact_id, method_type
          FROM contact_methods
          WHERE contact_id IN (${placeholders})
        `, contactIds);

        const contactMethodTypes = methods.reduce((acc, m) => {
          if (!acc[m.contact_id]) {
            acc[m.contact_id] = new Set();
          }
          acc[m.contact_id].add(m.method_type);
          return acc;
        }, {} as Record<string, Set<string>>);

        filteredContacts = contacts.filter(contact => {
          const methodTypes = contactMethodTypes[contact.id] || new Set();
          if (filters.hasEmail && !methodTypes.has('email')) {
            return false;
          }
          if (filters.hasPhone && !methodTypes.has('phone')) {
            return false;
          }
          return true;
        });
      }

      const populatedContacts = await this.populateContactMethods(filteredContacts);
      return ServiceResultBuilder.success(populatedContacts);
    } catch (error) {
      logger.error('Error getting all contacts with filters', { filters, error });
      return ServiceResultBuilder.fromError(error, 'Failed to get contacts');
    }
  }

  /**
   * Helper method to populate contact methods for a list of contacts
   */
  private async populateContactMethods(contacts: any[]): Promise<Contact[]> {
    if (!contacts || contacts.length === 0) {
      return [];
    }

    const contactIds = contacts.map(c => c.id);
    const placeholders = contactIds.map(() => '?').join(',');

    const allMethods = await this.db.dbAll(`
      SELECT * FROM contact_methods
      WHERE contact_id IN (${placeholders})
      ORDER BY contact_id, is_primary DESC, created_at ASC
    `, contactIds);

    // Group methods by contact_id
    const methodsByContactId = allMethods.reduce((acc, method) => {
      if (!acc[method.contact_id]) {
        acc[method.contact_id] = [];
      }
      acc[method.contact_id].push(method);
      return acc;
    }, {} as Record<string, any[]>);

    // Populate each contact
    return contacts.map(contact => {
      const methods = methodsByContactId[contact.id] || [];

      const emails = methods.filter((m: any) => m.method_type === 'email').map((m: any) => ({
        email: m.value,
        is_primary: m.is_primary === 1,
        subtype: m.subtype || 'work'
      }));

      const phones = methods.filter((m: any) => m.method_type === 'phone').map((m: any) => ({
        phone: m.value,
        is_primary: m.is_primary === 1,
        subtype: m.subtype || 'work'
      }));

      return {
        ...contact,
        methods,
        email: emails.find((e: any) => e.is_primary)?.email || emails[0]?.email || undefined,
        phone: phones.find((p: any) => p.is_primary)?.phone || phones[0]?.phone || undefined,
        emails: emails.length > 0 ? emails : undefined,
        phones: phones.length > 0 ? phones : undefined
      };
    });
  }

  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('ContactQueryService shut down');
  }
}