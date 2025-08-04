import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger';
import { DatabaseService } from '../../types/services';
import { ServiceResult } from '../../types/services';
import { ContactValidationService } from './ContactValidationService';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { sanitizeContactForLog } from '../../utils/piiSanitizer';

type ContactMethodType = 'email' | 'phone' | 'meeting' | 'address' | 'social';

interface ContactMethod {
  id: string;
  contact_id: string;
  method_type: ContactMethodType;
  subtype?: string;
  value: string;
  is_primary: boolean;
  metadata?: any;
  created_at: string;
  updated_at: string;
}

/**
 * ContactMethodService - Manages contact methods (email, phone, address, etc.)
 */
export class ContactMethodService extends DatabaseTransactionMixin {
  private validationService: ContactValidationService;

  constructor(db: DatabaseService) {
    super(db);
    this.validationService = new ContactValidationService();
  }

  /**
   * Add a contact method (email, phone, etc.)
   */
  async addContactMethod(contactId: string, method: any, skipTransaction = false): Promise<ServiceResult<string>> {
    try {
      // Validate method data
      const validation = this.validationService.validateContactMethod(method);
      if (!validation.isValid) {
        return {
          success: false,
          error: validation.error!,
          code: 400
        };
      }

      const methodId = uuidv4();
      const now = new Date().toISOString();
      const methodType = validation.sanitizedData.method_type;
      const value = validation.sanitizedData.value;
      const isPrimary = validation.sanitizedData.is_primary ? 1 : 0;
      const subtype = validation.sanitizedData.subtype || 'work';
      const metadata = validation.sanitizedData.metadata || null;

      if (!skipTransaction) {
        // Begin transaction for atomic operation only if not skipping
        await this.db.beginTransaction();
      }

      try {
        // If this is primary, unset other primary methods of the same type
        if (isPrimary) {
          await this.db.dbRun(
            'UPDATE contact_methods SET is_primary = 0 WHERE contact_id = ? AND method_type = ?',
            [contactId, methodType]
          );
        }
        
        // Insert into unified contact_methods table
        await this.db.dbRun(
          `INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, metadata, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [methodId, contactId, methodType, subtype, value, isPrimary, JSON.stringify(metadata), now, now]
        );

        if (!skipTransaction) {
          await this.db.commitTransaction();
        }

        logger.info('Contact method added successfully', {
          contactId: sanitizeContactForLog({ id: contactId }),
          methodType,
          methodId
        });

        return { success: true, data: methodId };
      } catch (error) {
        if (!skipTransaction) {
          await this.db.rollbackTransaction();
        }
        throw error;
      }
    } catch (error) {
      logger.error('Failed to add contact method', { 
        error,
        contactId: sanitizeContactForLog({ id: contactId })
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to add contact method'
      };
    }
  }


  /**
   * Get contact methods by contact ID and optional type filter
   */
  async getContactMethods(contactId: string, methodType?: string): Promise<ServiceResult<ContactMethod[]>> {
    try {
      let query = `SELECT * FROM contact_methods WHERE contact_id = ?`;
      const params: any[] = [contactId];

      if (methodType) {
        query += ` AND method_type = ?`;
        params.push(methodType);
      }

      query += ` ORDER BY is_primary DESC, created_at ASC`;

      const methods = await this.db.dbAll(query, params);

      // Parse metadata JSON
      const parsedMethods = methods.map(method => ({
        ...method,
        metadata: method.metadata ? JSON.parse(method.metadata) : null,
        is_primary: method.is_primary === 1
      }));

      return { success: true, data: parsedMethods };
    } catch (error) {
      logger.error('Failed to get contact methods', { 
        error,
        contactId: sanitizeContactForLog({ id: contactId })
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get contact methods',
        data: []
      };
    }
  }

  /**
   * Update a contact method
   */
  async updateContactMethod(methodId: string, updates: any): Promise<ServiceResult<boolean>> {
    try {
      // Validate if updating core fields
      if (updates.value || updates.method_type) {
        const validation = this.validationService.validateContactMethod({
          method_type: updates.method_type || 'email', // Default for validation
          value: updates.value,
          ...updates
        });
        if (!validation.isValid) {
          return {
            success: false,
            error: validation.error!,
            code: 400
          };
        }
      }

      const allowedFields = ['value', 'subtype', 'is_primary', 'metadata'];
      const updateFields: string[] = [];
      const updateValues: any[] = [];

      for (const field of allowedFields) {
        if (updates[field] !== undefined) {
          updateFields.push(`${field} = ?`);
          if (field === 'metadata') {
            updateValues.push(JSON.stringify(updates[field]));
          } else if (field === 'is_primary') {
            updateValues.push(updates[field] ? 1 : 0);
          } else {
            updateValues.push(updates[field]);
          }
        }
      }

      if (updateFields.length === 0) {
        return {
          success: false,
          error: 'No valid fields to update',
          code: 400
        };
      }

      updateFields.push('updated_at = ?');
      updateValues.push(new Date().toISOString());
      updateValues.push(methodId);

      await this.db.dbRun(
        `UPDATE contact_methods SET ${updateFields.join(', ')} WHERE id = ?`,
        updateValues
      );

      logger.info('Contact method updated', { methodId });
      return { success: true, data: true };
    } catch (error) {
      logger.error('Failed to update contact method', { error, methodId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to update contact method'
      };
    }
  }

  /**
   * Remove a contact method
   */
  async removeContactMethod(methodId: string): Promise<ServiceResult<boolean>> {
    try {
      await this.db.dbRun('DELETE FROM contact_methods WHERE id = ?', [methodId]);
      
      logger.info('Contact method removed', { methodId });
      return { success: true, data: true };
    } catch (error) {
      logger.error('Failed to remove contact method', { error, methodId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to remove contact method'
      };
    }
  }

  /**
   * Get primary email for a contact
   */
  async getPrimaryEmail(contactId: string): Promise<string | null> {
    try {
      const result = await this.db.dbGet(
        `SELECT value FROM contact_methods 
         WHERE contact_id = ? AND method_type = 'email' AND is_primary = 1
         LIMIT 1`,
        [contactId]
      );
      return result?.value || null;
    } catch (error) {
      logger.error('Failed to get primary email', { error, contactId });
      return null;
    }
  }

  /**
   * Get primary phone for a contact
   */
  async getPrimaryPhone(contactId: string): Promise<string | null> {
    try {
      const result = await this.db.dbGet(
        `SELECT value FROM contact_methods 
         WHERE contact_id = ? AND method_type = 'phone' AND is_primary = 1
         LIMIT 1`,
        [contactId]
      );
      return result?.value || null;
    } catch (error) {
      logger.error('Failed to get primary phone', { error, contactId });
      return null;
    }
  }

  /**
   * Set primary method for a type
   */
  async setPrimaryMethod(contactId: string, methodId: string, methodType: string): Promise<ServiceResult<boolean>> {
    try {
      await this.db.beginTransaction();

      try {
        // Unset all primary methods of this type
        await this.db.dbRun(
          'UPDATE contact_methods SET is_primary = 0 WHERE contact_id = ? AND method_type = ?',
          [contactId, methodType]
        );

        // Set the new primary
        await this.db.dbRun(
          'UPDATE contact_methods SET is_primary = 1 WHERE id = ? AND contact_id = ?',
          [methodId, contactId]
        );

        await this.db.commitTransaction();
        return { success: true, data: true };
      } catch (error) {
        await this.db.rollbackTransaction();
        throw error;
      }
    } catch (error) {
      logger.error('Failed to set primary method', { error, contactId, methodId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to set primary method'
      };
    }
  }

  /**
   * Get all emails for a contact
   */
  async getEmails(contactId: string): Promise<ContactMethod[]> {
    const result = await this.getContactMethods(contactId, 'email');
    return result.data || [];
  }

  /**
   * Get all phones for a contact
   */
  async getPhones(contactId: string): Promise<ContactMethod[]> {
    const result = await this.getContactMethods(contactId, 'phone');
    return result.data || [];
  }

  /**
   * Get all addresses for a contact
   */
  async getAddresses(contactId: string): Promise<ContactMethod[]> {
    const result = await this.getContactMethods(contactId, 'address');
    return result.data || [];
  }
}