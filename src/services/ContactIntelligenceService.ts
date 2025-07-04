import { logger } from '../utils/logger';
import { Contact } from '../types/database';
import type { ServiceResult, ContactService as ContactServiceType } from '../types/services';
import DatabaseService from './DatabaseService';

/**
 * Contact Intelligence Service
 * Provides duplicate detection, contact matching, and smart suggestions
 */
export class ContactIntelligenceService {
  #db: DatabaseService;
  #contactService: ContactServiceType;

  constructor(db: DatabaseService, contactService: ContactServiceType) {
    this.#db = db;
    this.#contactService = contactService;
  }

  /**
   * Find duplicate contacts using fuzzy matching algorithms
   */
  async findDuplicates(contactId?: string): Promise<any[]> {
    try {
      logger.info('Finding duplicate contacts', { contactId });

      // Get all contacts for analysis
      const allContactsResult = await this.#contactService.getAll();
      if (!allContactsResult.success || !allContactsResult.data) {
        throw new Error('Failed to fetch contacts for duplicate analysis');
      }

      const contacts = allContactsResult.data;
      const duplicates: any[] = [];

      // If specific contactId provided, find duplicates for that contact only
      if (contactId) {
        const targetContact = contacts.find(c => c.id === contactId);
        if (!targetContact) {
          return [];
        }
        
        const contactDuplicates = this.findDuplicatesForContact(targetContact, contacts);
        duplicates.push(...contactDuplicates);
      } else {
        // Find duplicates for all contacts
        const processedPairs = new Set<string>();
        
        for (let i = 0; i < contacts.length; i++) {
          for (let j = i + 1; j < contacts.length; j++) {
            const contact1 = contacts[i];
            const contact2 = contacts[j];
            
            // Create a unique pair identifier
            const pairId = [contact1.id, contact2.id].sort().join('___');
            if (processedPairs.has(pairId)) continue;
            processedPairs.add(pairId);

            const similarity = this.calculateContactSimilarity(contact1, contact2);
            if (similarity.confidence >= 75) { // 75% minimum confidence for duplicates
              duplicates.push({
                id: `dup-${pairId}`,
                name: contact1.first_name + ' ' + contact1.last_name,
                email: contact1.email || 'No email',
                company: contact1.company || '',
                confidence: similarity.confidence,
                conflictFields: similarity.conflicts,
                mergePreview: {
                  primaryContact: contact1,
                  duplicateContact: contact2,
                  suggestedMerge: this.generateMergeSuggestion(contact1, contact2, similarity)
                }
              });
            }
          }
        }
      }

      logger.info(`Found ${duplicates.length} duplicate contact pairs`);
      return duplicates;

    } catch (error) {
      logger.error('Error finding duplicate contacts:', error);
      throw error;
    }
  }

  /**
   * Find duplicates for a specific contact
   */
  private findDuplicatesForContact(targetContact: Contact, allContacts: Contact[]): any[] {
    const duplicates: any[] = [];

    for (const contact of allContacts) {
      if (contact.id === targetContact.id) continue;

      const similarity = this.calculateContactSimilarity(targetContact, contact);
      if (similarity.confidence >= 75) {
        duplicates.push({
          id: `dup-${targetContact.id}___${contact.id}`,
          name: targetContact.first_name + ' ' + targetContact.last_name,
          email: targetContact.email || 'No email',
          company: targetContact.company || '',
          confidence: similarity.confidence,
          conflictFields: similarity.conflicts,
          mergePreview: {
            primaryContact: targetContact,
            duplicateContact: contact,
            suggestedMerge: this.generateMergeSuggestion(targetContact, contact, similarity)
          }
        });
      }
    }

    return duplicates;
  }

  /**
   * Calculate similarity between two contacts using multiple algorithms
   */
  private calculateContactSimilarity(contact1: Contact, contact2: Contact): { confidence: number; conflicts: string[] } {
    const scores: { [key: string]: number } = {};
    const conflicts: string[] = [];

    // Name similarity (weighted heavily)
    const name1 = `${contact1.first_name} ${contact1.last_name}`.toLowerCase().trim();
    const name2 = `${contact2.first_name} ${contact2.last_name}`.toLowerCase().trim();
    scores.name = this.calculateStringSimilarity(name1, name2) * 0.4; // 40% weight

    // Email similarity (exact match or domain match)
    if (contact1.email && contact2.email) {
      if (contact1.email.toLowerCase() === contact2.email.toLowerCase()) {
        scores.email = 0.3; // 30% weight for exact email match
      } else {
        const domain1 = contact1.email.split('@')[1];
        const domain2 = contact2.email.split('@')[1];
        if (domain1 === domain2) {
          scores.email = 0.15; // 15% weight for same domain
        } else {
          scores.email = 0;
          conflicts.push('email');
        }
      }
    } else {
      scores.email = 0;
      if (contact1.email !== contact2.email) {
        conflicts.push('email');
      }
    }

    // Phone similarity
    if (contact1.phone && contact2.phone) {
      const phone1 = this.normalizePhone(contact1.phone);
      const phone2 = this.normalizePhone(contact2.phone);
      if (phone1 === phone2) {
        scores.phone = 0.2; // 20% weight
      } else {
        scores.phone = 0;
        conflicts.push('phone');
      }
    } else {
      scores.phone = 0;
      if (contact1.phone !== contact2.phone) {
        conflicts.push('phone');
      }
    }

    // Company similarity
    if (contact1.company && contact2.company) {
      const company1 = contact1.company.toLowerCase().trim();
      const company2 = contact2.company.toLowerCase().trim();
      scores.company = this.calculateStringSimilarity(company1, company2) * 0.1; // 10% weight
      
      if (scores.company < 0.05) { // If companies are very different
        conflicts.push('company');
      }
    } else {
      scores.company = 0;
      if (contact1.company !== contact2.company) {
        conflicts.push('company');
      }
    }

    const totalScore = Object.values(scores).reduce((sum, score) => sum + score, 0);
    const confidence = Math.round(totalScore * 100);

    return { confidence, conflicts };
  }

  /**
   * Calculate string similarity using Levenshtein distance
   */
  private calculateStringSimilarity(str1: string, str2: string): number {
    if (str1 === str2) return 1;
    if (!str1 || !str2) return 0;

    const matrix: number[][] = [];
    const len1 = str1.length;
    const len2 = str2.length;

    // Initialize matrix
    for (let i = 0; i <= len1; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= len2; j++) {
      matrix[0][j] = j;
    }

    // Fill matrix
    for (let i = 1; i <= len1; i++) {
      for (let j = 1; j <= len2; j++) {
        const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
        matrix[i][j] = Math.min(
          matrix[i - 1][j] + 1,      // deletion
          matrix[i][j - 1] + 1,      // insertion
          matrix[i - 1][j - 1] + cost // substitution
        );
      }
    }

    const maxLen = Math.max(len1, len2);
    const distance = matrix[len1][len2];
    return (maxLen - distance) / maxLen;
  }

  /**
   * Normalize phone number for comparison
   */
  private normalizePhone(phone: string): string {
    return phone.replace(/\D/g, '').replace(/^1/, ''); // Remove non-digits and leading 1
  }

  /**
   * Generate intelligent merge suggestion
   */
  private generateMergeSuggestion(contact1: Contact, contact2: Contact, similarity: any): any {
    const suggestion: any = {};

    // Use the most recent contact's name if different
    if (contact1.first_name && contact2.first_name) {
      const contact1Date = new Date(contact1.updated_at || contact1.created_at);
      const contact2Date = new Date(contact2.updated_at || contact2.created_at);
      
      if (contact1Date > contact2Date) {
        suggestion.first_name = contact1.first_name;
        suggestion.last_name = contact1.last_name;
      } else {
        suggestion.first_name = contact2.first_name;
        suggestion.last_name = contact2.last_name;
      }
    } else {
      suggestion.first_name = contact1.first_name || contact2.first_name;
      suggestion.last_name = contact1.last_name || contact2.last_name;
    }

    // Prefer non-empty email
    suggestion.email = contact1.email || contact2.email;

    // Prefer non-empty phone
    suggestion.phone = contact1.phone || contact2.phone;

    // Merge companies intelligently (prefer longer/more specific)
    if (contact1.company && contact2.company) {
      suggestion.company = contact1.company.length > contact2.company.length ? 
        contact1.company : contact2.company;
    } else {
      suggestion.company = contact1.company || contact2.company;
    }

    // Merge notes
    const notes: string[] = [];
    if (contact1.notes) notes.push(contact1.notes);
    if (contact2.notes && contact2.notes !== contact1.notes) notes.push(contact2.notes);
    suggestion.notes = notes.join('\n---\n');

    // Other fields - prefer non-empty values
    suggestion.linkedin = contact1.linkedin || contact2.linkedin;
    suggestion.job_title = contact1.job_title || contact2.job_title;

    suggestion.keepHistory = true; // Default to keeping history

    return suggestion;
  }

  /**
   * Merge two contacts
   */
  async mergeDuplicateContacts(duplicateId: string, customMerge?: any): Promise<any> {
    try {
      logger.info('Starting contact merge process', { duplicateId, hasCustomMerge: !!customMerge });

      // Parse duplicate ID to get contact IDs
      // Format is: dup-contact1-contact2
      const match = duplicateId.match(/^dup-(.+)$/);
      if (!match) {
        throw new Error(`Invalid duplicate ID format: ${duplicateId}`);
      }

      const pairId = match[1];
      // Split the pairId back to get individual contact IDs
      // The pairId was created as [contact1.id, contact2.id].sort().join('___')
      const contactIds = pairId.split('___');
      
      if (contactIds.length !== 2) {
        throw new Error(`Invalid duplicate ID format: ${duplicateId}`);
      }

      const [primaryId, duplicateContactId] = contactIds;

      // Get both contacts
      const primaryResult = await this.#contactService.getById(primaryId);
      const duplicateResult = await this.#contactService.getById(duplicateContactId);

      if (!primaryResult.success || !duplicateResult.success) {
        throw new Error('Failed to fetch contacts for merging');
      }

      const primaryContact = primaryResult.data!;
      const duplicateContact = duplicateResult.data!;

      // Generate merge data
      const similarity = this.calculateContactSimilarity(primaryContact, duplicateContact);
      const suggestedMerge = this.generateMergeSuggestion(primaryContact, duplicateContact, similarity);
      const finalMergeData = customMerge || suggestedMerge;

      // Update primary contact with merged data
      const updateResult = await this.#contactService.update(primaryId, finalMergeData);
      if (!updateResult.success) {
        throw new Error(`Failed to update primary contact: ${updateResult.error}`);
      }

      // Delete the duplicate contact
      const deleteResult = await this.#contactService.delete(duplicateContactId);
      if (!deleteResult.success) {
        throw new Error(`Failed to delete duplicate contact: ${deleteResult.error}`);
      }

      logger.info(`Successfully merged contacts ${primaryId} and ${duplicateContactId}`);

      return {
        success: true,
        primaryContactId: primaryId,
        deletedContactId: duplicateContactId,
        mergedData: finalMergeData
      };

    } catch (error) {
      logger.error('Error merging duplicate contacts:', error);
      throw error;
    }
  }

  /**
   * Get merge preview for specific duplicate
   */
  async getMergePreview(duplicateId: string): Promise<any> {
    try {
      // Parse duplicate ID
      // Format is: dup-contact1-contact2
      const match = duplicateId.match(/^dup-(.+)$/);
      if (!match) {
        throw new Error(`Invalid duplicate ID format: ${duplicateId}`);
      }

      const pairId = match[1];
      // Split the pairId back to get individual contact IDs
      // The pairId was created as [contact1.id, contact2.id].sort().join('___')
      const contactIds = pairId.split('___');
      
      if (contactIds.length !== 2) {
        throw new Error(`Invalid duplicate ID format: ${duplicateId}`);
      }

      const [primaryId, duplicateContactId] = contactIds;

      // Get both contacts
      const primaryResult = await this.#contactService.getById(primaryId);
      const duplicateResult = await this.#contactService.getById(duplicateContactId);

      if (!primaryResult.success || !duplicateResult.success) {
        throw new Error('Failed to fetch contacts for merge preview');
      }

      const primaryContact = primaryResult.data!;
      const duplicateContact = duplicateResult.data!;

      // Calculate similarity and generate merge suggestion
      const similarity = this.calculateContactSimilarity(primaryContact, duplicateContact);
      const suggestedMerge = this.generateMergeSuggestion(primaryContact, duplicateContact, similarity);

      return {
        id: duplicateId,
        primaryContact,
        duplicateContact,
        suggestedMerge,
        conflictFields: similarity.conflicts,
        confidence: similarity.confidence
      };

    } catch (error) {
      logger.error('Error getting merge preview:', error);
      throw error;
    }
  }
}

export default ContactIntelligenceService;