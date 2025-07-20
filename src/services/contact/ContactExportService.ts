// @ts-nocheck
import fs from 'fs/promises';
import path from 'path';
import { logger } from '../../utils/logger';
import { DatabaseService } from '../../types/services';
import { Contact } from '../../types/database';
import { ContactMethodService } from './ContactMethodService';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';

/**
 * ContactExportService - Handles contact export to various formats
 */
export class ContactExportService extends DatabaseTransactionMixin {
  private contactMethodService: ContactMethodService;

  constructor(db: DatabaseService) {
    super(db);
    this.contactMethodService = new ContactMethodService(db);
  }

  /**
   * Export contacts to file
   */
  async exportContacts(filePath: string, format: string, contacts?: Contact[]): Promise<void> {
    try {
      // Ensure directory exists
      const dir = path.dirname(filePath);
      await fs.mkdir(dir, { recursive: true });

      // Get contacts if not provided
      if (!contacts) {
        const allContacts = await this.db.dbAll('SELECT * FROM contacts ORDER BY last_name, first_name');
        contacts = allContacts;
      }

      // Export based on format
      switch (format.toLowerCase()) {
        case 'csv':
          await this.exportToCSV(filePath, contacts);
          break;
        case 'json':
          await this.exportToJSON(filePath, contacts);
          break;
        case 'vcard':
        case 'vcf':
          await this.exportToVCard(filePath, contacts);
          break;
        default:
          throw new Error(`Unsupported export format: ${format}`);
      }

      logger.info('Contacts exported successfully', {
        format,
        count: contacts.length,
        filePath
      });
    } catch (error) {
      logger.error('Failed to export contacts', { error, format, filePath });
      throw error;
    }
  }

  /**
   * Export single contact details
   */
  async exportContactDetails(contactId: string, filePath: string, format: string): Promise<void> {
    try {
      const contact = await this.db.dbGet(
        'SELECT * FROM contacts WHERE id = ?',
        [contactId]
      );

      if (!contact) {
        throw new Error('Contact not found');
      }

      await this.exportContacts(filePath, format, [contact]);
    } catch (error) {
      logger.error('Failed to export contact details', { error, contactId });
      throw error;
    }
  }

  /**
   * Export to CSV format
   */
  private async exportToCSV(filePath: string, contacts: Contact[]): Promise<void> {
    const headers = [
      'ID',
      'First Name',
      'Last Name',
      'Email',
      'Phone',
      'Company',
      'Notes',
      'Last Contacted',
      'Created At',
      'Updated At'
    ];

    const rows = [headers.join(',')];

    for (const contact of contacts) {
      // Get primary email and phone
      const primaryEmail = await this.contactMethodService.getPrimaryEmail(contact.id);
      const primaryPhone = await this.contactMethodService.getPrimaryPhone(contact.id);

      const row = [
        contact.id,
        this.escapeCSV(contact.first_name),
        this.escapeCSV(contact.last_name),
        this.escapeCSV(primaryEmail || ''),
        this.escapeCSV(primaryPhone || ''),
        this.escapeCSV(contact.company || ''),
        this.escapeCSV(contact.notes || ''),
        contact.last_contacted || '',
        new Date(contact.created_at).toISOString(),
        new Date(contact.updated_at).toISOString()
      ];

      rows.push(row.join(','));
    }

    await fs.writeFile(filePath, rows.join('\n'), 'utf8');
  }

  /**
   * Export to JSON format
   */
  private async exportToJSON(filePath: string, contacts: Contact[]): Promise<void> {
    const exportData = [];

    for (const contact of contacts) {
      // Get all contact methods
      const methods = await this.contactMethodService.getContactMethods(contact.id);
      
      const emails = methods.data?.filter(m => m.method_type === 'email').map(m => ({
        value: m.value,
        type: m.subtype,
        isPrimary: m.is_primary
      })) || [];

      const phones = methods.data?.filter(m => m.method_type === 'phone').map(m => ({
        value: m.value,
        type: m.subtype,
        isPrimary: m.is_primary
      })) || [];

      const addresses = methods.data?.filter(m => m.method_type === 'address').map(m => ({
        value: m.value,
        type: m.subtype,
        metadata: m.metadata
      })) || [];

      exportData.push({
        ...contact,
        emails,
        phones,
        addresses
      });
    }

    await fs.writeFile(filePath, JSON.stringify(exportData, null, 2), 'utf8');
  }

  /**
   * Export to vCard format
   */
  private async exportToVCard(filePath: string, contacts: Contact[]): Promise<void> {
    const vcards = [];

    for (const contact of contacts) {
      const vcard = await this.generateVCard(contact);
      vcards.push(vcard);
    }

    await fs.writeFile(filePath, vcards.join('\n'), 'utf8');
  }

  /**
   * Generate vCard for a contact
   */
  private async generateVCard(contact: Contact): Promise<string> {
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${contact.first_name} ${contact.last_name}`,
      `N:${contact.last_name};${contact.first_name};;;`
    ];

    // Get contact methods
    const methods = await this.contactMethodService.getContactMethods(contact.id);
    
    // Add emails
    const emails = methods.data?.filter(m => m.method_type === 'email') || [];
    for (const email of emails) {
      const type = email.is_primary ? 'PREF' : email.subtype?.toUpperCase() || 'WORK';
      lines.push(`EMAIL;TYPE=${type}:${email.value}`);
    }

    // Add phones
    const phones = methods.data?.filter(m => m.method_type === 'phone') || [];
    for (const phone of phones) {
      const type = phone.is_primary ? 'PREF' : phone.subtype?.toUpperCase() || 'WORK';
      lines.push(`TEL;TYPE=${type}:${phone.value}`);
    }

    // Add company if available
    if (contact.company) {
      lines.push(`ORG:${contact.company}`);
    }

    // Add notes if available
    if (contact.notes) {
      lines.push(`NOTE:${contact.notes.replace(/\n/g, '\\n')}`);
    }

    lines.push('END:VCARD');
    return lines.join('\r\n');
  }

  /**
   * Escape CSV field
   */
  private escapeCSV(field: string): string {
    if (!field) return '';
    
    // If field contains comma, quote, or newline, wrap in quotes
    if (field.includes(',') || field.includes('"') || field.includes('\n')) {
      // Escape quotes by doubling them
      return `"${field.replace(/"/g, '""')}"`;
    }
    
    return field;
  }

  /**
   * Import contacts from file
   */
  async importContacts(filePath: string, format: string): Promise<{ success: number; failed: number; errors: string[] }> {
    try {
      const content = await fs.readFile(filePath, 'utf8');
      
      switch (format.toLowerCase()) {
        case 'csv':
          return await this.importFromCSV(content);
        case 'json':
          return await this.importFromJSON(content);
        case 'vcard':
        case 'vcf':
          return await this.importFromVCard(content);
        default:
          throw new Error(`Unsupported import format: ${format}`);
      }
    } catch (error) {
      logger.error('Failed to import contacts', { error, format, filePath });
      throw error;
    }
  }

  /**
   * Import from CSV
   */
  private async importFromCSV(content: string): Promise<{ success: number; failed: number; errors: string[] }> {
    // Implementation would parse CSV and create contacts
    // This is a placeholder for the actual implementation
    logger.warn('CSV import not yet implemented');
    return { success: 0, failed: 0, errors: ['CSV import not yet implemented'] };
  }

  /**
   * Import from JSON
   */
  private async importFromJSON(content: string): Promise<{ success: number; failed: number; errors: string[] }> {
    // Implementation would parse JSON and create contacts
    // This is a placeholder for the actual implementation
    logger.warn('JSON import not yet implemented');
    return { success: 0, failed: 0, errors: ['JSON import not yet implemented'] };
  }

  /**
   * Import from vCard
   */
  private async importFromVCard(content: string): Promise<{ success: number; failed: number; errors: string[] }> {
    // Implementation would parse vCard and create contacts
    // This is a placeholder for the actual implementation
    logger.warn('vCard import not yet implemented');
    return { success: 0, failed: 0, errors: ['vCard import not yet implemented'] };
  }
}