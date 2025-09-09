import { logger } from '../../utils/logger';
import { DatabaseService } from '../../types/services';
import { Contact } from '../../types/database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { withServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { ContactDeduplicationService } from './ContactDeduplicationService';

/**
 * ContactIntelligenceService - Handles duplicate detection and contact intelligence operations
 */
export class ContactIntelligenceService extends DatabaseTransactionMixin {
  private deduplicationService?: ContactDeduplicationService;

  constructor(db: DatabaseService, deduplicationService?: ContactDeduplicationService) {
    super(db);
    this.deduplicationService = deduplicationService;
  }

  /**
   * Find duplicate contacts using enhanced deduplication service
   */
  async findDuplicates(contactId?: string, contacts?: Contact[]): Promise<any[]> {
    const startTime = Date.now();
    
    const result = await withServiceErrorHandling(
      async () => {
        logger.info('🔍 Starting enhanced duplicate detection process', { 
          contactId, 
          mode: contactId ? 'specific-contact' : 'full-scan',
          usingEnhancedService: !!this.deduplicationService,
          timestamp: new Date().toISOString()
        });

        // Get contacts if not provided
        if (!contacts) {
          const sql = 'SELECT * FROM contacts ORDER BY last_name, first_name';
          contacts = await this.db.dbAll(sql) as Contact[];
        }
        
        if (!contacts || !Array.isArray(contacts)) {
          logger.error('❌ Failed to fetch contacts for duplicate analysis');
          throw new Error('Failed to fetch contacts for duplicate analysis');
        }

        const duplicates: any[] = [];
        
        logger.info('📊 Contact data retrieved for analysis', { 
          totalContacts: contacts.length,
          hasContactId: !!contactId,
          usingEnhancedService: !!this.deduplicationService
        });

        // Use enhanced deduplication service if available
        if (this.deduplicationService && contacts.length > 0) {
          if (contactId) {
            // Find duplicates for specific contact
            const targetContact = contacts.find(c => c.id === contactId);
            if (!targetContact) {
              logger.warn('⚠️ Target contact not found for duplicate detection', { contactId });
              return [];
            }
            
            const formData = this.convertContactToFormData(targetContact);
            const deduplicationResult = await this.deduplicationService.checkForDuplicates(formData);
            
            if (deduplicationResult.hasDuplicates && deduplicationResult.possibleDuplicates) {
              duplicates.push(...deduplicationResult.possibleDuplicates.map(dup => ({
                id: `dup-${targetContact.id}-${dup.id}`,
                name: dup.name,
                email: dup.email,
                phone: dup.phone,
                company: dup.company,
                confidence: dup.confidence,
                conflictFields: dup.matchingFields || [],
                mergePreview: {
                  primaryContact: targetContact,
                  duplicateContact: contacts?.find(c => c.id === dup.id),
                  suggestedMerge: {
                    action: 'merge',
                    reasoning: `Enhanced match with ${dup.confidence}% confidence`
                  }
                }
              })));
            }
          } else {
            // Scan all contacts using the enhanced service
            const processedContacts = new Set<string>();
            
            for (let i = 0; i < contacts.length; i++) {
              const contact = contacts[i];
              if (processedContacts.has(contact.id)) continue;
              
              // Log progress for large datasets
              if (i % 50 === 0 && i > 0) {
                logger.info('📊 Enhanced duplicate detection progress', {
                  processed: i,
                  total: contacts.length,
                  percentage: Math.round((i / contacts.length) * 100)
                });
              }

              const formData = this.convertContactToFormData(contact);
              const deduplicationResult = await this.deduplicationService.checkForDuplicates(formData);
              
              if (deduplicationResult.hasDuplicates && deduplicationResult.possibleDuplicates) {
                for (const dup of deduplicationResult.possibleDuplicates) {
                  // Avoid processing the same pair twice
                  const pairId = [contact.id, dup.id].sort().join('___');
                  if (processedContacts.has(pairId)) continue;
                  processedContacts.add(pairId);
                  
                  const duplicateContact = contacts.find(c => c.id === dup.id);
                  if (duplicateContact) {
                    duplicates.push({
                      id: `dup-${pairId}`,
                      name: dup.name,
                      email: dup.email,
                      phone: dup.phone,
                      company: dup.company,
                      confidence: dup.confidence,
                      conflictFields: dup.matchingFields || [],
                      mergePreview: {
                        primaryContact: contact,
                        duplicateContact: duplicateContact,
                        suggestedMerge: {
                          action: 'merge',
                          reasoning: `Enhanced match with ${dup.confidence}% confidence using sophisticated deduplication strategies`
                        }
                      }
                    });
                  }
                }
              }
            }
          }
        } else {
          // Fallback to basic duplicate detection if enhanced service not available
          logger.warn('⚠️ Enhanced deduplication service not available, using fallback method');
          duplicates.push(...await this.basicDuplicateDetection(contacts, contactId));
        }

        const endTime = Date.now();
        logger.info('✅ Enhanced duplicate detection completed', {
          duplicatesFound: duplicates.length,
          executionTimeMs: endTime - startTime,
          usingEnhancedService: !!this.deduplicationService
        });

        return duplicates;
      },
      createErrorContext('find duplicates', 'ContactIntelligenceService', { contactId }),
      [] // fallback value
    );
    
    return result.success ? result.data || [] : [];
  }

  /**
   * Convert contact to form data format expected by deduplication service
   */
  private convertContactToFormData(contact: Contact) {
    return {
      firstName: contact.first_name || '',
      lastName: contact.last_name || '',
      emails: contact.email ? [{ id: `email-0`, value: contact.email, isPrimary: true }] : [],
      phones: contact.phone ? [{ id: `phone-0`, value: contact.phone, isPrimary: true }] : [],
      addresses: [],
      meetingIds: [],
      company: contact.company || '',
      jobTitle: contact.job_title || '',
      notes: contact.notes || '',
      linkedinUrl: contact.linkedin || ''
    };
  }

  /**
   * Basic duplicate detection fallback when enhanced service is not available
   */
  private async basicDuplicateDetection(contacts: Contact[], contactId?: string): Promise<any[]> {
    const duplicates: any[] = [];

    if (contactId) {
      const targetContact = contacts.find(c => c.id === contactId);
      if (!targetContact) {
        return [];
      }
      
      const contactDuplicates = this.findDuplicatesForContact(targetContact, contacts);
      duplicates.push(...contactDuplicates);
    } else {
      // Find duplicates for all contacts using basic algorithm
      const processedPairs = new Set<string>();
      
      for (let i = 0; i < contacts.length; i++) {
        for (let j = i + 1; j < contacts.length; j++) {
          const contact1 = contacts[i];
          const contact2 = contacts[j];
          
          const pairId = [contact1.id, contact2.id].sort().join('___');
          if (processedPairs.has(pairId)) continue;
          processedPairs.add(pairId);

          const similarity = this.calculateContactSimilarity(contact1, contact2);
          
          if (similarity.confidence >= 60) {
            const duplicate = this.createDuplicateResult(contact1, contact2, similarity);
            duplicates.push(duplicate);
          }
        }
      }
    }

    return duplicates;
  }

  /**
   * Find duplicates for a specific contact (fallback method)
   */
  private findDuplicatesForContact(targetContact: Contact, allContacts: Contact[]): any[] {
    const duplicates: any[] = [];
    
    for (const contact of allContacts) {
      if (contact.id === targetContact.id) continue;
      
      const similarity = this.calculateContactSimilarity(targetContact, contact);
      
      if (similarity.confidence >= 60) {
        const duplicate = this.createDuplicateResult(targetContact, contact, similarity);
        duplicates.push(duplicate);
      }
    }

    return duplicates;
  }

  /**
   * Create a duplicate result object
   */
  private createDuplicateResult(contact1: Contact, contact2: Contact, similarity: { confidence: number; conflicts: string[] }) {
    const pairId = [contact1.id, contact2.id].sort().join('___');
    
    return {
      id: `dup-${pairId}`,
      name: `${contact1.first_name || ''} ${contact1.last_name || ''}`.trim() || 'Unknown',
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
  }

  /**
   * Calculate similarity between two contacts
   */
  private calculateContactSimilarity(contact1: Contact, contact2: Contact): { confidence: number; conflicts: string[] } {
    const scores: { [key: string]: number } = {};
    const conflicts: string[] = [];

    // First name similarity (25% weight)
    const firstName1 = (contact1.first_name || '').toLowerCase().trim();
    const firstName2 = (contact2.first_name || '').toLowerCase().trim();
    if (firstName1 && firstName2) {
      scores.firstName = this.calculateStringSimilarity(firstName1, firstName2) * 0.25;
    } else {
      scores.firstName = 0;
      if (firstName1 !== firstName2) conflicts.push('first_name');
    }

    // Last name similarity (25% weight)
    const lastName1 = (contact1.last_name || '').toLowerCase().trim();
    const lastName2 = (contact2.last_name || '').toLowerCase().trim();
    if (lastName1 && lastName2) {
      scores.lastName = this.calculateStringSimilarity(lastName1, lastName2) * 0.25;
    } else {
      scores.lastName = 0;
      if (lastName1 !== lastName2) conflicts.push('last_name');
    }

    // Email similarity (35% weight)
    const email1 = (contact1.email || '').toLowerCase().trim();
    const email2 = (contact2.email || '').toLowerCase().trim();
    if (email1 && email2) {
      if (email1 === email2) {
        scores.email = 35;
      } else {
        // Check if same domain
        const domain1 = email1.split('@')[1];
        const domain2 = email2.split('@')[1];
        if (domain1 && domain2 && domain1 === domain2) {
          scores.email = 10; // Partial score for same domain
        } else {
          scores.email = 0;
        }
      }
    } else {
      scores.email = 0;
      if (email1 !== email2) conflicts.push('email');
    }

    // Phone similarity (15% weight)
    const phone1 = this.normalizePhone(contact1.phone || '');
    const phone2 = this.normalizePhone(contact2.phone || '');
    if (phone1 && phone2) {
      scores.phone = phone1 === phone2 ? 15 : 0;
    } else {
      scores.phone = 0;
      if (phone1 !== phone2) conflicts.push('phone');
    }

    // Company similarity (10% weight) - increased from 5%
    const company1 = (contact1.company || '').toLowerCase().trim();
    const company2 = (contact2.company || '').toLowerCase().trim();
    if (company1 && company2) {
      const companySimilarity = this.calculateStringSimilarity(company1, company2);
      if (companySimilarity >= 0.8) {
        scores.company = 10; // Full weight for high similarity
      } else {
        scores.company = companySimilarity * 0.05; // Partial weight
      }
    } else {
      scores.company = 0;
      if (company1 !== company2) conflicts.push('company');
    }

    // Add bonus for identical full names (25% bonus)
    if (firstName1 && lastName1 && firstName2 && lastName2 &&
        firstName1 === firstName2 && lastName1 === lastName2) {
      scores.identicalNameBonus = 25;
    }

    // Calculate total confidence (cap at 100)
    const totalScore = Object.values(scores).reduce((sum, score) => sum + score, 0);
    const confidence = Math.min(100, Math.round(totalScore));

    return { confidence, conflicts };
  }

  /**
   * Calculate string similarity using Levenshtein distance
   */
  private calculateStringSimilarity(str1: string, str2: string): number {
    const matrix: number[][] = [];
    const len1 = str1.length;
    const len2 = str2.length;

    // Edge cases
    if (len1 === 0) return len2 === 0 ? 1 : 0;
    if (len2 === 0) return 0;

    // Initialize matrix
    for (let i = 0; i <= len2; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= len1; j++) {
      matrix[0][j] = j;
    }

    // Fill matrix
    for (let i = 1; i <= len2; i++) {
      for (let j = 1; j <= len1; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1, // substitution
            matrix[i][j - 1] + 1,     // insertion
            matrix[i - 1][j] + 1      // deletion
          );
        }
      }
    }

    const distance = matrix[len2][len1];
    const maxLen = Math.max(len1, len2);
    return 1 - (distance / maxLen);
  }

  /**
   * Normalize phone number for comparison
   */
  private normalizePhone(phone: string): string {
    // Remove all non-digits
    let normalized = phone.replace(/\D/g, '');
    
    // Remove country code if present (1 for US/Canada)
    if (normalized.length === 11 && normalized.startsWith('1')) {
      normalized = normalized.substring(1);
    }
    
    return normalized;
  }

  /**
   * Generate merge suggestion for duplicate contacts
   */
  private generateMergeSuggestion(primary: Contact, duplicate: Contact, similarity: any): Partial<Contact> {
    const merged: Partial<Contact> = {
      id: primary.id,
      first_name: primary.first_name || duplicate.first_name,
      last_name: primary.last_name || duplicate.last_name,
      email: primary.email || duplicate.email,
      phone: primary.phone || duplicate.phone,
      company: primary.company || duplicate.company,
      job_title: primary.job_title || duplicate.job_title,
      notes: this.mergeNotes(primary.notes || undefined, duplicate.notes || undefined),
      website: primary.website || duplicate.website,
      linkedin_url: primary.linkedin_url || duplicate.linkedin_url,
      twitter_url: primary.twitter_url || duplicate.twitter_url,
      created_at: Math.min(
        typeof primary.created_at === 'number' ? primary.created_at : parseInt(primary.created_at || '0'),
        typeof duplicate.created_at === 'number' ? duplicate.created_at : parseInt(duplicate.created_at || '0')
      ).toString(),
      updated_at: Date.now().toString()
    };

    // Keep the most recent last_contacted
    if (primary.last_contacted || duplicate.last_contacted) {
      merged.last_contacted = Math.max(
        parseInt(primary.last_contacted || '0'), 
        parseInt(duplicate.last_contacted || '0')
      ).toString();
    }

    return merged;
  }

  /**
   * Merge notes from two contacts
   */
  private mergeNotes(notes1?: string, notes2?: string): string {
    if (!notes1 && !notes2) return '';
    if (!notes1) return notes2!;
    if (!notes2) return notes1;
    
    // Combine notes with separator
    return `${notes1}\n\n--- Merged from duplicate ---\n\n${notes2}`;
  }

  /**
   * Merge duplicate contact
   */
  async mergeDuplicate(duplicateId: string): Promise<{ success: boolean; error?: string; data?: any }> {
    return withServiceErrorHandling(
      async () => {
        let primaryId: string;
        let duplicateContactId: string;

        // Try to parse the new format first: dup-<contactId1>___<contactId2>
        const match = duplicateId.match(/^dup-(.+)$/);
        
        if (match) {
          // New format - extract contact IDs from the pair
          const pairId = match[1];
          const contactIds = pairId.split('___');
          
          if (contactIds.length !== 2) {
            throw new Error(`Invalid duplicate ID format: ${duplicateId}`);
          }
          
          [primaryId, duplicateContactId] = contactIds;
        } else {
          // Fallback: assume duplicateId is actually a contact ID
          // In this case, we need to find another contact to merge with
          logger.info('Using legacy format - treating duplicate ID as contact ID', { duplicateId });
          
          duplicateContactId = duplicateId;
          
          // Find the contact to get basic info for finding merge candidates
          const duplicateContact = await this.db.dbGet(
            'SELECT * FROM contacts WHERE id = ?',
            [duplicateContactId]
          ) as Contact;
          
          if (!duplicateContact) {
            throw new Error(`Contact not found: ${duplicateContactId}`);
          }
          
          // Find duplicates for this contact
          const duplicates = await this.findDuplicates(duplicateContactId);
          
          if (duplicates.length === 0) {
            throw new Error(`No duplicates found for contact: ${duplicateContactId}`);
          }
          
          // Use the first duplicate's primary contact as the merge target
          const bestMatch = duplicates[0];
          const bestMatchPairId = bestMatch.id.match(/^dup-(.+)$/)?.[1];
          
          if (!bestMatchPairId) {
            throw new Error(`Invalid duplicate format found: ${bestMatch.id}`);
          }
          
          const contactIds = bestMatchPairId.split('___');
          // Set the other contact as primary (not the one we're merging)
          primaryId = contactIds.find((id: string) => id !== duplicateContactId) || contactIds[0];
        }
        
        logger.info('🔄 Starting duplicate merge', { 
          duplicateId, 
          primaryId, 
          duplicateContactId 
        });

        // Fetch both contacts
        const primaryResult = await this.db.dbGet(
          'SELECT * FROM contacts WHERE id = ?',
          [primaryId]
        );
        
        const duplicateResult = await this.db.dbGet(
          'SELECT * FROM contacts WHERE id = ?',
          [duplicateContactId]
        );

        if (!primaryResult || !duplicateResult) {
          throw new Error('Failed to fetch contacts for merge');
        }

        // Generate merge data
        const similarity = this.calculateContactSimilarity(primaryResult, duplicateResult);
        const mergedData = this.generateMergeSuggestion(primaryResult, duplicateResult, similarity);

        // Perform merge in transaction
        const result = await this.withTransaction(async (db) => {
          // Update primary contact with merged data
          const updateFields: string[] = [];
          const updateValues: any[] = [];
          
          Object.entries(mergedData).forEach(([key, value]) => {
            if (key !== 'id' && key !== 'created_at' && value !== undefined) {
              updateFields.push(`${key} = ?`);
              updateValues.push(value as any);
            }
          });
          
          updateValues.push(primaryId);
          
          await db.dbRun(
            `UPDATE contacts SET ${updateFields.join(', ')} WHERE id = ?`,
            updateValues
          );

          // Migrate contact methods from duplicate to primary
          await db.dbRun(
            `UPDATE contact_methods SET contact_id = ? WHERE contact_id = ?`,
            [primaryId, duplicateContactId]
          );

          // Delete duplicate contact
          await db.dbRun(
            'DELETE FROM contacts WHERE id = ?',
            [duplicateContactId]
          );

          return { primaryId, duplicateContactId, mergedData };
        });

        logger.info('✅ Duplicate merge completed', result);
        return result;
      },
      createErrorContext('merge duplicate', 'ContactIntelligenceService', { duplicateId })
    );
  }
}