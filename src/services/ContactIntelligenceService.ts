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
    const startTime = Date.now();
    try {
      logger.info('🔍 Starting duplicate detection process', { 
        contactId, 
        mode: contactId ? 'specific-contact' : 'full-scan',
        timestamp: new Date().toISOString()
      });

      // Get all contacts for analysis
      logger.info('🔄 Fetching all contacts from ContactService', { 
        serviceType: this.#contactService.constructor.name,
        timestamp: new Date().toISOString()
      });
      
      const contacts = await this.#contactService.getAll();
      
      if (!contacts || !Array.isArray(contacts)) {
        logger.error('❌ Failed to fetch contacts for duplicate analysis', { 
          contactsType: typeof contacts,
          isArray: Array.isArray(contacts),
          contactsLength: contacts && Array.isArray(contacts) ? (contacts as any[]).length : 'null/undefined'
        });
        throw new Error('Failed to fetch contacts for duplicate analysis');
      }
      const duplicates: any[] = [];
      
      logger.info('📊 Contact data retrieved for analysis', { 
        totalContacts: contacts.length,
        hasContactId: !!contactId,
        contactsWithEmail: contacts.filter(c => c.email).length,
        contactsWithPhone: contacts.filter(c => c.phone).length,
        contactsWithCompany: contacts.filter(c => c.company).length
      });

      // If specific contactId provided, find duplicates for that contact only
      if (contactId) {
        const targetContact = contacts.find(c => c.id === contactId);
        if (!targetContact) {
          logger.warn('⚠️ Target contact not found for duplicate detection', { contactId });
          return [];
        }
        
        logger.info('🎯 Analyzing specific contact for duplicates', {
          targetContactId: contactId,
          targetContactName: `${targetContact.first_name} ${targetContact.last_name}`,
          targetContactEmail: targetContact.email
        });
        
        const contactDuplicates = this.findDuplicatesForContact(targetContact, contacts);
        duplicates.push(...contactDuplicates);
      } else {
        // Find duplicates for all contacts
        const processedPairs = new Set<string>();
        let totalComparisons = 0;
        let highConfidenceMatches = 0;
        let mediumConfidenceMatches = 0;
        
        logger.info('🔄 Starting full database duplicate scan', {
          totalContacts: contacts.length,
          expectedComparisons: (contacts.length * (contacts.length - 1)) / 2
        });
        
        for (let i = 0; i < contacts.length; i++) {
          for (let j = i + 1; j < contacts.length; j++) {
            const contact1 = contacts[i];
            const contact2 = contacts[j];
            totalComparisons++;
            
            // Create a unique pair identifier
            const pairId = [contact1.id, contact2.id].sort().join('___');
            if (processedPairs.has(pairId)) {
              logger.debug('⏭️ Skipping already processed pair', { pairId });
              continue;
            }
            processedPairs.add(pairId);

            const similarity = this.calculateContactSimilarity(contact1, contact2);
            
            logger.debug('🔍 Contact comparison result', {
              contact1: { id: contact1.id, name: `${contact1.first_name} ${contact1.last_name}`, email: contact1.email },
              contact2: { id: contact2.id, name: `${contact2.first_name} ${contact2.last_name}`, email: contact2.email },
              confidence: similarity.confidence,
              conflicts: similarity.conflicts,
              isDuplicate: similarity.confidence >= 60
            });

            if (similarity.confidence >= 90) {
              highConfidenceMatches++;
            } else if (similarity.confidence >= 60) {
              mediumConfidenceMatches++;
            }

            if (similarity.confidence >= 60) { // 60% minimum confidence for duplicates (lowered from 75%)
              const duplicate = {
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
              };
              
              duplicates.push(duplicate);
              
              logger.info('✅ Duplicate detected', {
                duplicateId: duplicate.id,
                confidence: similarity.confidence,
                primaryContact: `${contact1.first_name} ${contact1.last_name} (${contact1.email})`,
                duplicateContact: `${contact2.first_name} ${contact2.last_name} (${contact2.email})`,
                conflicts: similarity.conflicts
              });
            }
          }
          
          // Log progress every 10 contacts
          if (i % 10 === 0 && i > 0) {
            logger.info('📈 Duplicate scan progress', {
              processedContacts: i,
              totalContacts: contacts.length,
              comparisonsCompleted: totalComparisons,
              duplicatesFound: duplicates.length,
              progressPercentage: Math.round((i / contacts.length) * 100)
            });
          }
        }
        
        logger.info('📊 Full scan statistics', {
          totalComparisons,
          highConfidenceMatches,
          mediumConfidenceMatches,
          duplicatesFound: duplicates.length
        });
      }

      const endTime = Date.now();
      const executionTime = endTime - startTime;
      
      logger.info('🎉 Duplicate detection process completed', { 
        duplicatesFound: duplicates.length,
        executionTimeMs: executionTime,
        executionTimeSec: (executionTime / 1000).toFixed(2),
        contactsAnalyzed: contactId ? 1 : contacts.length,
        averageTimePerContact: contactId ? executionTime : Math.round(executionTime / contacts.length)
      });
      
      return duplicates;

    } catch (error) {
      const endTime = Date.now();
      const executionTime = endTime - startTime;
      
      logger.error('❌ Error in duplicate detection process', { 
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        executionTimeMs: executionTime,
        contactId
      });
      throw error;
    }
  }

  /**
   * Find duplicates for a specific contact
   */
  private findDuplicatesForContact(targetContact: Contact, allContacts: Contact[]): any[] {
    const duplicates: any[] = [];
    const startTime = Date.now();
    let comparisons = 0;
    let potentialMatches = 0;

    logger.info('🎯 Finding duplicates for specific contact', {
      targetContactId: targetContact.id,
      targetContactName: `${targetContact.first_name} ${targetContact.last_name}`,
      targetContactEmail: targetContact.email,
      totalContactsToCheck: allContacts.length - 1
    });

    for (const contact of allContacts) {
      if (contact.id === targetContact.id) continue;
      
      comparisons++;
      const similarity = this.calculateContactSimilarity(targetContact, contact);
      
      logger.debug('🔍 Specific contact comparison', {
        targetContact: `${targetContact.first_name} ${targetContact.last_name}`,
        compareContact: `${contact.first_name} ${contact.last_name}`,
        confidence: similarity.confidence,
        conflicts: similarity.conflicts,
        isDuplicate: similarity.confidence >= 60
      });

      if (similarity.confidence >= 50) {
        potentialMatches++;
      }

      if (similarity.confidence >= 60) {
        const duplicate = {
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
        };
        
        duplicates.push(duplicate);
        
        logger.info('✅ Duplicate found for specific contact', {
          targetContact: `${targetContact.first_name} ${targetContact.last_name}`,
          duplicateContact: `${contact.first_name} ${contact.last_name}`,
          confidence: similarity.confidence,
          conflicts: similarity.conflicts
        });
      }
    }

    const endTime = Date.now();
    logger.info('📊 Specific contact duplicate search completed', {
      targetContactId: targetContact.id,
      comparisons,
      potentialMatches,
      duplicatesFound: duplicates.length,
      executionTimeMs: endTime - startTime
    });

    return duplicates;
  }

  /**
   * Calculate similarity between two contacts using multiple algorithms
   */
  private calculateContactSimilarity(contact1: Contact, contact2: Contact): { confidence: number; conflicts: string[] } {
    const scores: { [key: string]: number } = {};
    const conflicts: string[] = [];
    
    logger.debug('🧮 Calculating contact similarity', {
      contact1: {
        id: contact1.id,
        name: `${contact1.first_name || ''} ${contact1.last_name || ''}`.trim(),
        email: contact1.email || 'none',
        phone: contact1.phone || 'none',
        company: contact1.company || 'none'
      },
      contact2: {
        id: contact2.id,
        name: `${contact2.first_name || ''} ${contact2.last_name || ''}`.trim(),
        email: contact2.email || 'none',
        phone: contact2.phone || 'none',
        company: contact2.company || 'none'
      }
    });

    // First name similarity (25% weight)
    const firstName1 = (contact1.first_name || '').toLowerCase().trim();
    const firstName2 = (contact2.first_name || '').toLowerCase().trim();
    if (firstName1 && firstName2) {
      scores.firstName = this.calculateStringSimilarity(firstName1, firstName2) * 0.25;
    } else {
      scores.firstName = 0;
      if (firstName1 !== firstName2) {
        conflicts.push('first_name');
      }
    }

    // Last name similarity (25% weight)
    const lastName1 = (contact1.last_name || '').toLowerCase().trim();
    const lastName2 = (contact2.last_name || '').toLowerCase().trim();
    if (lastName1 && lastName2) {
      scores.lastName = this.calculateStringSimilarity(lastName1, lastName2) * 0.25;
    } else {
      scores.lastName = 0;
      if (lastName1 !== lastName2) {
        conflicts.push('last_name');
      }
    }

    // Email similarity (exact match gets high weight)
    if (contact1.email && contact2.email) {
      if (contact1.email.toLowerCase() === contact2.email.toLowerCase()) {
        scores.email = 0.35; // 35% weight for exact email match
      } else {
        const domain1 = contact1.email.split('@')[1];
        const domain2 = contact2.email.split('@')[1];
        if (domain1 === domain2) {
          scores.email = 0.1; // 10% weight for same domain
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

    // Phone similarity (exact match gets high weight)
    if (contact1.phone && contact2.phone) {
      const phone1 = this.normalizePhone(contact1.phone);
      const phone2 = this.normalizePhone(contact2.phone);
      if (phone1 === phone2) {
        scores.phone = 0.15; // 15% weight for exact phone match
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

    // Company similarity (10% weight)
    const company1 = (contact1.company || '').toLowerCase().trim();
    const company2 = (contact2.company || '').toLowerCase().trim();
    if (company1 && company2) {
      if (company1 === company2) {
        scores.company = 0.1; // 10% weight for exact company match
      } else {
        const companySimilarity = this.calculateStringSimilarity(company1, company2);
        if (companySimilarity > 0.8) {
          scores.company = 0.05; // 5% for very similar companies
        } else {
          scores.company = 0;
          conflicts.push('company');
        }
      }
    } else {
      scores.company = 0;
      if (company1 !== company2) {
        conflicts.push('company');
      }
    }

    // Bonus for identical full names (Option 2: Better handling of identical names)
    const fullName1 = `${firstName1} ${lastName1}`.trim();
    const fullName2 = `${firstName2} ${lastName2}`.trim();
    if (fullName1 && fullName2 && fullName1 === fullName2 && fullName1.length > 0) {
      scores.identicalNameBonus = 0.25; // 25% bonus for identical full names
      logger.debug('🎯 Identical full name bonus applied', {
        fullName: fullName1,
        bonusPoints: 25
      });
    }

    const totalScore = Object.values(scores).reduce((sum, score) => sum + score, 0);
    const confidence = Math.min(100, Math.round(totalScore * 100)); // Cap at 100%

    logger.debug('📊 Similarity calculation result', {
      contact1Name: `${contact1.first_name} ${contact1.last_name}`,
      contact2Name: `${contact2.first_name} ${contact2.last_name}`,
      scores: {
        firstName: Math.round((scores.firstName || 0) * 100),
        lastName: Math.round((scores.lastName || 0) * 100),
        email: Math.round((scores.email || 0) * 100),
        phone: Math.round((scores.phone || 0) * 100),
        company: Math.round((scores.company || 0) * 100),
        identicalNameBonus: Math.round((scores.identicalNameBonus || 0) * 100)
      },
      totalScore: Math.round(totalScore * 100),
      confidence,
      conflicts,
      isDuplicate: confidence >= 60
    });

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
    // Remove all non-digits
    let normalized = phone.replace(/\D/g, '');
    
    // Remove leading country codes (1 for US/Canada, 001 international prefix for US)
    if (normalized.startsWith('001')) {
      normalized = normalized.substring(3);
    } else if (normalized.startsWith('1') && normalized.length === 11) {
      normalized = normalized.substring(1);
    }
    
    return normalized;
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

      if (!primaryResult?.success || !duplicateResult?.success) {
        throw new Error('Failed to fetch contacts for merging');
      }

      const primaryContact = primaryResult.data;
      const duplicateContact = duplicateResult.data;
      
      if (!primaryContact || !duplicateContact) {
        throw new Error('Failed to fetch contact data for merging');
      }

      // Generate merge data
      const similarity = this.calculateContactSimilarity(primaryContact, duplicateContact);
      const suggestedMerge = this.generateMergeSuggestion(primaryContact, duplicateContact, similarity);
      const finalMergeData = (customMerge as Record<string, any>) || suggestedMerge;

      // Update primary contact with merged data
      const updateResult = await this.#contactService.update(primaryId, finalMergeData as Record<string, any>);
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
      logger.error('Error merging duplicate contacts:', { 
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      });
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

      if (!primaryResult?.success || !duplicateResult?.success) {
        throw new Error('Failed to fetch contacts for merge preview');
      }

      const primaryContact = primaryResult.data;
      const duplicateContact = duplicateResult.data;
      
      if (!primaryContact || !duplicateContact) {
        throw new Error('Failed to fetch contact data for merge preview');
      }

      // Calculate similarity and generate merge suggestion
      const similarity = this.calculateContactSimilarity(primaryContact, duplicateContact);
      const suggestedMerge = this.generateMergeSuggestion(primaryContact, duplicateContact, similarity) as Record<string, any>;

      return {
        id: duplicateId,
        primaryContact,
        duplicateContact,
        suggestedMerge,
        conflictFields: similarity.conflicts,
        confidence: similarity.confidence
      };

    } catch (error) {
      logger.error('Error getting merge preview:', { 
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      });
      throw error;
    }
  }
}

export default ContactIntelligenceService;