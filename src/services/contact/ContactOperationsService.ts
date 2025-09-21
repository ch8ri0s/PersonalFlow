/**
 * ContactOperationsService - Bulk operations and specialized updates for contacts
 *
 * Part of the decomposed ContactService architecture.
 * Handles bulk operations, timestamp updates, and legacy compatibility methods.
 * Extends DatabaseTransactionMixin for standardized transaction management.
 */

import { logger } from '../../utils/logger';
import { Contact } from '../../types/database';
import { ServiceResult } from '../../types/services';
import { DatabaseService } from '../../types/services';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { ContactValidationService } from './ContactValidationService';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { formatPhoneToE164, parseEmailDomain } from '../../utils/contactHelpers';

/**
 * Operations service for bulk and specialized contact operations
 */
export class ContactOperationsService extends DatabaseTransactionMixin {
  private initialized = false;
  private validationService: ContactValidationService;

  constructor(db: DatabaseService) {
    super(db);
    this.validationService = new ContactValidationService();
  }

  async initialize(): Promise<void> {
    if (!this.initialized) {
      this.initialized = true;
      logger.info('ContactOperationsService initialized');
    }
  }

  async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  /**
   * Bulk update contacts with transaction management
   */
  async bulkUpdate(updates: any[]): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();

      if (!updates || !Array.isArray(updates) || updates.length === 0) {
        return ServiceResultBuilder.error('No updates provided');
      }

      // PERFORMANCE OPTIMIZATION: Use transaction for bulk updates
      await this.db.beginTransaction();

      try {
        const failed: string[] = [];

        for (const update of updates) {
          if (!update.id) {
            failed.push('Missing contact ID');
            continue;
          }

          // Build dynamic UPDATE query based on provided fields
          const updatableFields = ['first_name', 'last_name', 'notes', 'linkedin_url', 'updated_at'];
          const fieldsToUpdate = Object.keys(update).filter(key =>
            key !== 'id' && updatableFields.includes(key)
          );

          if (fieldsToUpdate.length === 0) {
            continue; // Skip if no valid fields to update
          }

          const setClause = fieldsToUpdate.map(field => `${field} = ?`).join(', ');
          const values = fieldsToUpdate.map(field => update[field]);
          values.push(update.id); // Add ID for WHERE clause

          try {
            await this.db.dbRun(
              `UPDATE contacts SET ${setClause}, updated_at = datetime('now') WHERE id = ?`,
              values
            );
          } catch (err) {
            failed.push(`Failed to update contact ${update.id}: ${err}`);
            logger.error('Individual update failed in bulk operation', { contactId: update.id, error: err });
          }
        }

        if (failed.length > 0) {
          await this.db.rollbackTransaction();
          logger.warn(`Bulk update failed: ${failed.length}/${updates.length} failed`);
          return ServiceResultBuilder.error(`${failed.length} updates failed: ${failed.slice(0, 3).join(', ')}`);
        }

        await this.db.commitTransaction();
      } catch (error) {
        await this.db.rollbackTransaction();
        throw error;
      }

      logger.info(`Bulk update completed successfully: ${updates.length} contacts updated`);
      return ServiceResultBuilder.success(true);
    } catch (error) {
      logger.error('Error in bulk update', { error });
      return ServiceResultBuilder.fromError(error, 'Bulk update failed');
    }
  }

  /**
   * Update last contacted timestamp for a contact
   */
  async updateLastContacted(contactId: string, date?: string): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();

      // Verify contact exists
      const contactExists = await this.db.dbGet('SELECT id FROM contacts WHERE id = ?', [contactId]);
      if (!contactExists) {
        return ServiceResultBuilder.error('Contact not found');
      }

      const updateDate = date || new Date().toISOString();
      const result = await this.withTransaction(async (db) => {
        await db.dbRun(`
          UPDATE contacts SET last_contacted_at = ?, updated_at = ? WHERE id = ?
        `, [updateDate, new Date().toISOString(), contactId]);
        return true;
      });

      if (result.success) {
        logger.info('Updated last contacted date', { contactId, date: updateDate });
        return ServiceResultBuilder.success(result.data || true);
      }

      return ServiceResultBuilder.error(result.error || 'Failed to update last contacted date');
    } catch (error) {
      logger.error('Error updating last contacted', { contactId, date, error });
      return ServiceResultBuilder.fromError(error, 'Failed to update last contacted date');
    }
  }

  /**
   * Extract contact methods from input data
   */
  extractContactMethods(data: Partial<Contact>): any[] {
    const methods: any[] = [];

    // Determine default country from email TLD if available
    const getPrimaryEmail = (): string | undefined => {
      const emailsArr: any[] = Array.isArray((data as any).emails) ? (data as any).emails : [];
      return (
        emailsArr.find((e) => e?.isPrimary)?.value ||
        emailsArr[0]?.value ||
        (data as any).email ||
        undefined
      );
    };

    const inferDefaultCountryFromEmailTld = (): string | undefined => {
      const email = getPrimaryEmail();
      const domain = email ? parseEmailDomain(email) : null;
      if (!domain) return undefined;
      const parts = domain.split('.');
      const tld = (parts[parts.length - 1] || '').toUpperCase();
      if (tld === 'CH') return 'CH';
      if (tld === 'FR') return 'FR';
      if (tld === 'DE') return 'DE';
      if (tld === 'IT') return 'IT';
      if (tld === 'AT') return 'AT';
      if (tld === 'ES') return 'ES';
      return undefined;
    };

    const defaultCountry = inferDefaultCountryFromEmailTld();

    // Handle email (legacy single field or modern array)
    if (data.email) {
      methods.push({
        method_type: 'email',
        subtype: 'work',
        value: data.email.toLowerCase(),
        is_primary: true
      });
    }

    if ((data as any).emails && Array.isArray((data as any).emails)) {
      (data as any).emails.forEach((email: any, index: number) => {
        if (email?.value) {
          methods.push({
            method_type: 'email',
            subtype: email.label || email.subtype || 'work',
            value: String(email.value).toLowerCase(),
            is_primary: email.isPrimary || index === 0
          });
        }
      });
    }

    // Handle phone (legacy single field or modern array) with normalization
    const normalizePhone = (raw: string): string => {
      const res = formatPhoneToE164(String(raw), defaultCountry);
      return res.isValid && res.formatted ? res.formatted : String(raw);
    };

    if (data.phone) {
      methods.push({
        method_type: 'phone',
        subtype: 'work',
        value: normalizePhone(data.phone),
        is_primary: true
      });
    }

    if ((data as any).phones && Array.isArray((data as any).phones)) {
      (data as any).phones.forEach((phone: any, index: number) => {
        if (phone?.value) {
          methods.push({
            method_type: 'phone',
            subtype: phone.label || phone.subtype || 'work',
            value: normalizePhone(phone.value),
            is_primary: phone.isPrimary || index === 0
          });
        }
      });
    }

    // Handle social media
    if (data.linkedin_url) {
      methods.push({
        method_type: 'social',
        subtype: 'linkedin',
        value: data.linkedin_url,
        is_primary: false
      });
    }

    if (data.twitter_url) {
      methods.push({
        method_type: 'social',
        subtype: 'twitter',
        value: data.twitter_url,
        is_primary: false
      });
    }

    if (data.website) {
      methods.push({
        method_type: 'social',
        subtype: 'website',
        value: data.website,
        is_primary: false
      });
    }

    return methods;
  }

  /**
   * Validate contact data
   */
  async validateContact(data: any): Promise<ServiceResult<boolean>> {
    try {
      const validation = await this.validationService.validateCoreContactData(data);
      if (validation.isValid) {
        return ServiceResultBuilder.success(true);
      } else {
        return ServiceResultBuilder.error(validation.error || 'Validation failed');
      }
    } catch (error) {
      logger.error('Error validating contact', { error });
      return ServiceResultBuilder.fromError(error, 'Contact validation failed');
    }
  }

  /**
   * Legacy method: Create contact (wrapper)
   */
  async createContact(data: any, createFn: (data: any) => Promise<ServiceResult<Contact>>): Promise<Contact | null> {
    const result = await createFn(data);
    return result.success ? (result.data || null) : null;
  }

  /**
   * Legacy method: Delete contact (wrapper)
   */
  async deleteContact(id: string, deleteFn: (id: string) => Promise<ServiceResult<boolean>>): Promise<boolean> {
    const result = await deleteFn(id);
    return result.success ? (result.data || false) : false;
  }

  /**
   * Legacy method: Get contact by ID (wrapper)
   */
  async getContactById(id: string, getByIdFn: (id: string) => Promise<ServiceResult<Contact | null>>): Promise<Contact | null> {
    const result = await getByIdFn(id);
    return result.success ? result.data || null : null;
  }

  /**
   * Legacy method: Update contact (wrapper)
   */
  async updateContact(id: string, data: Partial<Contact>, updateFn: (id: string, data: Partial<Contact>) => Promise<ServiceResult<Contact>>): Promise<Contact | null> {
    const result = await updateFn(id, data);
    return result.success ? (result.data || null) : null;
  }

  /**
   * Legacy method: Get contacts with compatibility wrapper
   */
  async getContacts(filters: any, getAllFn: (filters: any) => Promise<ServiceResult<Contact[]>>): Promise<ServiceResult<{ success: boolean; contacts: Contact[] }>> {
    try {
      const contactsResult = await getAllFn(filters);
      if (!contactsResult.success) {
        return ServiceResultBuilder.success({ success: false, contacts: [] });
      }
      return ServiceResultBuilder.success({ success: true, contacts: contactsResult.data || [] });
    } catch (error) {
      logger.error('Error getting contacts', { error });
      return ServiceResultBuilder.success({ success: false, contacts: [] });
    }
  }

  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('ContactOperationsService shut down');
  }
}