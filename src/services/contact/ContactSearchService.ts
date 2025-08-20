import { logger } from '../../utils/logger';
import { DatabaseService, ContactFilter } from '../../types/services';
import { Contact } from '../../types/database';
import { sanitizeSearchQueryForLog } from '../../utils/piiSanitizer';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';

/**
 * ContactSearchService - Handles contact search and filtering operations
 */
export class ContactSearchService extends DatabaseTransactionMixin {
  constructor(db: DatabaseService) {
    super(db);
  }

  /**
   * Search contacts by query string
   */
  async search(query: string): Promise<Contact[]> {
    try {
      const searchTerm = `%${query}%`;
      
      const sql = `
        SELECT DISTINCT c.* 
        FROM contacts c
        LEFT JOIN contact_methods cm ON c.id = cm.contact_id
        WHERE 
          c.first_name LIKE ? OR 
          c.last_name LIKE ? OR 
          cm.value LIKE ? OR
          c.notes LIKE ?
        ORDER BY c.last_name, c.first_name
      `;
      
      const contacts = await this.db.dbAll(sql, [
        searchTerm,
        searchTerm, 
        searchTerm,
        searchTerm
      ]);

      logger.info('Contact search completed', {
        query: sanitizeSearchQueryForLog(query),
        resultCount: contacts.length
      });

      return contacts;
    } catch (error) {
      logger.error('Failed to search contacts', { 
        error,
        query: sanitizeSearchQueryForLog(query)
      });
      return [];
    }
  }

  /**
   * Get all contacts with optional filtering
   */
  async getAll(filters?: ContactFilter): Promise<Contact[]> {
    try {
      let sql = `
        SELECT DISTINCT c.*
        FROM contacts c
        LEFT JOIN contact_methods cm ON c.id = cm.contact_id
        WHERE 1=1
      `;
      const params: any[] = [];

      // Apply filters
      if (filters) {
        if (filters.search) {
          const searchTerm = `%${filters.search}%`;
          sql += ` AND (
            c.first_name LIKE ? OR 
            c.last_name LIKE ? OR 
            cm.value LIKE ? OR
            c.notes LIKE ?
          )`;
          params.push(searchTerm, searchTerm, searchTerm, searchTerm);
        }

        if (filters.hasEmail !== undefined) {
          if (filters.hasEmail) {
            sql += ` AND EXISTS (
              SELECT 1 FROM contact_methods 
              WHERE contact_id = c.id AND method_type = 'email'
            )`;
          } else {
            sql += ` AND NOT EXISTS (
              SELECT 1 FROM contact_methods 
              WHERE contact_id = c.id AND method_type = 'email'
            )`;
          }
        }

        if (filters.hasPhone !== undefined) {
          if (filters.hasPhone) {
            sql += ` AND EXISTS (
              SELECT 1 FROM contact_methods 
              WHERE contact_id = c.id AND method_type = 'phone'
            )`;
          } else {
            sql += ` AND NOT EXISTS (
              SELECT 1 FROM contact_methods 
              WHERE contact_id = c.id AND method_type = 'phone'
            )`;
          }
        }

        if (filters.createdAfter) {
          sql += ` AND c.created_at >= ?`;
          params.push(filters.createdAfter);
        }

        if (filters.createdBefore) {
          sql += ` AND c.created_at <= ?`;
          params.push(filters.createdBefore);
        }

        if (filters.lastContactedAfter) {
          sql += ` AND c.last_contacted >= ?`;
          params.push(filters.lastContactedAfter);
        }

        if (filters.lastContactedBefore) {
          sql += ` AND c.last_contacted <= ?`;
          params.push(filters.lastContactedBefore);
        }

        // Sorting
        const sortField = filters.sortBy || 'last_name';
        const sortOrder = filters.sortOrder || 'ASC';
        const validSortFields = ['first_name', 'last_name', 'created_at', 'updated_at', 'last_contacted'];
        const validSortOrders = ['ASC', 'DESC'];
        
        if (validSortFields.includes(sortField) && validSortOrders.includes(sortOrder.toUpperCase())) {
          sql += ` ORDER BY c.${sortField} ${sortOrder.toUpperCase()}`;
        } else {
          sql += ` ORDER BY c.last_name ASC, c.first_name ASC`;
        }

        // Pagination
        if (filters.limit) {
          sql += ` LIMIT ?`;
          params.push(filters.limit);
          
          if (filters.offset) {
            sql += ` OFFSET ?`;
            params.push(filters.offset);
          }
        }
      } else {
        sql += ` ORDER BY c.last_name ASC, c.first_name ASC`;
      }

      const contacts = await this.db.dbAll(sql, params);

      logger.info('Retrieved contacts with filters', {
        filterCount: Object.keys(filters || {}).length,
        resultCount: contacts.length
      });

      return contacts;
    } catch (error) {
      logger.error('Failed to get contacts', { error });
      return [];
    }
  }

  /**
   * Get contacts by organization
   */
  async getByOrganization(organizationName: string): Promise<Contact[]> {
    try {
      const sql = `
        SELECT DISTINCT c.*
        FROM contacts c
        JOIN relations r ON c.id = r.from_entity_id
        JOIN entities e ON r.to_entity_id = e.id
        WHERE r.type = 'employment' 
          AND e.type = 'organization'
          AND e.name = ?
        ORDER BY c.last_name, c.first_name
      `;
      
      const contacts = await this.db.dbAll(sql, [organizationName]);

      logger.info('Retrieved contacts by organization', {
        organization: organizationName,
        count: contacts.length
      });

      return contacts;
    } catch (error) {
      logger.error('Failed to get contacts by organization', { 
        error,
        organization: organizationName 
      });
      return [];
    }
  }

  /**
   * Get contacts by user ID
   */
  async getByUser(userId: string): Promise<Contact[]> {
    try {
      const sql = `
        SELECT * FROM contacts 
        WHERE user_id = ?
        ORDER BY last_name, first_name
      `;
      
      const contacts = await this.db.dbAll(sql, [userId]);

      logger.info('Retrieved contacts by user', {
        userId,
        count: contacts.length
      });

      return contacts;
    } catch (error) {
      logger.error('Failed to get contacts by user', { error, userId });
      return [];
    }
  }

  /**
   * Count contacts matching filters
   */
  async count(filters?: ContactFilter): Promise<number> {
    try {
      let sql = `
        SELECT COUNT(DISTINCT c.id) as count
        FROM contacts c
        LEFT JOIN contact_methods cm ON c.id = cm.contact_id
        WHERE 1=1
      `;
      const params: any[] = [];

      // Apply same filters as getAll (without pagination)
      if (filters) {
        if (filters.search) {
          const searchTerm = `%${filters.search}%`;
          sql += ` AND (
            c.first_name LIKE ? OR 
            c.last_name LIKE ? OR 
            cm.value LIKE ? OR
            c.notes LIKE ?
          )`;
          params.push(searchTerm, searchTerm, searchTerm, searchTerm);
        }

        if (filters.hasEmail !== undefined) {
          if (filters.hasEmail) {
            sql += ` AND EXISTS (
              SELECT 1 FROM contact_methods 
              WHERE contact_id = c.id AND method_type = 'email'
            )`;
          }
        }

        if (filters.hasPhone !== undefined) {
          if (filters.hasPhone) {
            sql += ` AND EXISTS (
              SELECT 1 FROM contact_methods 
              WHERE contact_id = c.id AND method_type = 'phone'
            )`;
          }
        }
      }

      const result = await this.db.dbGet(sql, params);
      return result?.count || 0;
    } catch (error) {
      logger.error('Failed to count contacts', { error });
      return 0;
    }
  }

  /**
   * Get recently contacted contacts
   */
  async getRecentlyContacted(limit: number = 10): Promise<Contact[]> {
    try {
      const sql = `
        SELECT * FROM contacts 
        WHERE last_contacted IS NOT NULL
        ORDER BY last_contacted DESC
        LIMIT ?
      `;
      
      return await this.db.dbAll(sql, [limit]);
    } catch (error) {
      logger.error('Failed to get recently contacted', { error });
      return [];
    }
  }

  /**
   * Get contacts not contacted recently
   */
  async getNotContactedRecently(days: number = 30): Promise<Contact[]> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - days);
      
      const sql = `
        SELECT * FROM contacts 
        WHERE last_contacted IS NULL 
           OR last_contacted < ?
        ORDER BY last_contacted ASC, last_name ASC
      `;
      
      return await this.db.dbAll(sql, [cutoffDate.toISOString()]);
    } catch (error) {
      logger.error('Failed to get not contacted recently', { error });
      return [];
    }
  }
}