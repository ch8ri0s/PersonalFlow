import { Contact } from '../../../../types';
import { UnifiedContactFormData, DuplicateCheckResult, DuplicateContact } from '../../../../renderer/src/types/UnifiedContactModal';
import { IFuzzyMatchingStrategy, DeduplicationConfig } from '../interfaces';
import { DeduplicationConstants } from '../constants';
import { logger } from '../../../../utils/logger';

/**
 * Fuzzy matching strategy for contact deduplication
 * Uses string similarity algorithms as fallback when AI services are unavailable
 */
export class FuzzyMatchingStrategy implements IFuzzyMatchingStrategy {
  private initialized = false;

  async initialize(): Promise<void> {
    this.initialized = true;
    if (logger && logger.debug) {
      logger.debug('FuzzyMatchingStrategy: Initialized');
    }
  }

  isAvailable(): boolean {
    return this.initialized;
  }

  getPriority(): number {
    return DeduplicationConstants.STRATEGY_PRIORITIES.FUZZY_MATCHING;
  }

  getName(): string {
    return 'FuzzyMatching';
  }

  async checkForDuplicates(
    contactData: UnifiedContactFormData,
    existingContacts: Contact[],
    config: DeduplicationConfig
  ): Promise<DuplicateCheckResult> {
    return this.findFuzzyMatches(
      contactData,
      existingContacts,
      config.confidenceThreshold
    );
  }

  /**
   * Find fuzzy matches for contact using enhanced string similarity
   */
  async findFuzzyMatches(
    newContact: UnifiedContactFormData,
    existingContacts: Contact[],
    threshold: number
  ): Promise<DuplicateCheckResult> {
    try {
      if (logger && logger.info) {
        logger.info('FuzzyMatchingStrategy: Starting enhanced fuzzy matching', {
          newContact: {
            firstName: newContact.firstName,
            lastName: newContact.lastName
          },
          existingContactsCount: existingContacts.length,
          threshold
        });
      }

      const firstName = newContact.firstName?.toLowerCase() || '';
      const lastName = newContact.lastName?.toLowerCase() || '';

      if (!firstName && !lastName) {
        return {
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: [],
          reasoning: 'No name provided for fuzzy matching analysis'
        };
      }

      let highestConfidence = 0;
      const matches: DuplicateContact[] = [];
      const confidenceDetails: string[] = [];

      for (const contact of existingContacts) {
        const matchResult = this.calculateContactSimilarity(newContact, contact);
        
        if (matchResult.confidence > highestConfidence) {
          highestConfidence = matchResult.confidence;
        }

        // Add to matches if confidence is above minimum threshold
        if (matchResult.confidence > DeduplicationConstants.CONFIDENCE_THRESHOLDS.FUZZY_MATCHING_MINIMUM) {
          matches.push({
            id: contact.id.toString(),
            name: `${contact.first_name} ${contact.last_name}`.trim(),
            email: contact.email || 
              (Array.isArray(contact.emails) && contact.emails[0] ? 
                (typeof contact.emails[0] === 'string' ? contact.emails[0] : contact.emails[0].email) : '') || '',
            phone: contact.phone || 
              (Array.isArray(contact.phones) && contact.phones[0] ? 
                (typeof contact.phones[0] === 'string' ? contact.phones[0] : contact.phones[0].phone) : '') || '',
            company: contact.company || '',
            confidence: matchResult.confidence,
            matchingFields: matchResult.matchingFields
          });

          confidenceDetails.push(
            `Contact "${contact.first_name} ${contact.last_name}": ${matchResult.confidence}% similar (${matchResult.reasoning})`
          );
        }
      }

      // Filter by user-specified threshold
      const filteredMatches = matches.filter(match => match.confidence >= threshold);

      const reasoning = confidenceDetails.length > 0
        ? `Enhanced fuzzy matching found potential duplicates: ${confidenceDetails.slice(0, 3).join('; ')}${confidenceDetails.length > 3 ? `... and ${confidenceDetails.length - 3} more` : ''}`
        : `Fuzzy matching analysis found no close matches. Highest similarity: ${highestConfidence}% (AI service unavailable, using fallback algorithms)`;

      const result: DuplicateCheckResult = {
        hasDuplicates: filteredMatches.length > 0,
        confidence: filteredMatches.length > 0 
          ? Math.max(...filteredMatches.map(d => d.confidence))
          : highestConfidence,
        possibleDuplicates: filteredMatches,
        reasoning: reasoning
      };

      if (logger && logger.info) {
        logger.info('FuzzyMatchingStrategy: Analysis completed', {
          hasDuplicates: result.hasDuplicates,
          confidence: result.confidence,
          matchesFound: filteredMatches.length,
          totalCandidates: matches.length
        });
      }

      return result;
    } catch (error) {
      if (logger && logger.error) {
        logger.error('FuzzyMatchingStrategy: Fuzzy matching failed', { error });
      } else {
        console.error('FuzzyMatchingStrategy: Fuzzy matching failed', error);
      }
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: `Fuzzy matching failed: ${error instanceof Error ? error.message : String(error)}`
      };
    }
  }

  /**
   * Calculate comprehensive similarity between two contacts
   */
  private calculateContactSimilarity(
    newContact: UnifiedContactFormData,
    existingContact: Contact
  ): { confidence: number; matchingFields: string[]; reasoning: string } {
    const similarities: { [key: string]: number } = {};
    const matchingFields: string[] = [];
    const reasoningParts: string[] = [];

    // Name similarity
    const firstNameSimilarity = this.calculateSimilarity(
      newContact.firstName || '',
      existingContact.first_name || ''
    );
    const lastNameSimilarity = this.calculateSimilarity(
      newContact.lastName || '',
      existingContact.last_name || ''
    );

    similarities.firstName = firstNameSimilarity;
    similarities.lastName = lastNameSimilarity;

    if (firstNameSimilarity > DeduplicationConstants.STRING_SIMILARITY.HIGH_SIMILARITY_THRESHOLD) {
      matchingFields.push('firstName');
      reasoningParts.push(`first name ${Math.round(firstNameSimilarity * 100)}% similar`);
    }
    if (lastNameSimilarity > DeduplicationConstants.STRING_SIMILARITY.HIGH_SIMILARITY_THRESHOLD) {
      matchingFields.push('lastName');
      reasoningParts.push(`last name ${Math.round(lastNameSimilarity * 100)}% similar`);
    }

    // Email similarity
    const emailSimilarity = this.calculateEmailSimilarity(newContact, existingContact);
    if (emailSimilarity > 0) {
      similarities.email = emailSimilarity;
      if (emailSimilarity > 0.9) {
        matchingFields.push('email');
        reasoningParts.push(`email ${Math.round(emailSimilarity * 100)}% similar`);
      }
    }

    // Phone similarity
    const phoneSimilarity = this.calculatePhoneSimilarity(newContact, existingContact);
    if (phoneSimilarity > 0) {
      similarities.phone = phoneSimilarity;
      if (phoneSimilarity > 0.8) {
        matchingFields.push('phone');
        reasoningParts.push(`phone ${Math.round(phoneSimilarity * 100)}% similar`);
      }
    }

    // Company similarity
    const companySimilarity = this.calculateSimilarity(
      newContact.company || '',
      existingContact.company || ''
    );
    if (companySimilarity > 0) {
      similarities.company = companySimilarity;
      if (companySimilarity > DeduplicationConstants.STRING_SIMILARITY.HIGH_SIMILARITY_THRESHOLD) {
        matchingFields.push('company');
        reasoningParts.push(`company ${Math.round(companySimilarity * 100)}% similar`);
      }
    }

    // Calculate weighted overall similarity
    const overallSimilarity = 
      similarities.firstName * DeduplicationConstants.FIELD_WEIGHTS.FIRST_NAME +
      similarities.lastName * DeduplicationConstants.FIELD_WEIGHTS.LAST_NAME +
      (similarities.email || 0) * DeduplicationConstants.FIELD_WEIGHTS.EMAIL +
      (similarities.phone || 0) * DeduplicationConstants.FIELD_WEIGHTS.PHONE +
      (similarities.company || 0) * DeduplicationConstants.FIELD_WEIGHTS.COMPANY;

    // Normalize by total possible weight
    const totalWeight = DeduplicationConstants.FIELD_WEIGHTS.FIRST_NAME +
                       DeduplicationConstants.FIELD_WEIGHTS.LAST_NAME +
                       (similarities.email ? DeduplicationConstants.FIELD_WEIGHTS.EMAIL : 0) +
                       (similarities.phone ? DeduplicationConstants.FIELD_WEIGHTS.PHONE : 0) +
                       (similarities.company ? DeduplicationConstants.FIELD_WEIGHTS.COMPANY : 0);

    const confidence = Math.round((overallSimilarity / totalWeight) * 100);

    const reasoning = reasoningParts.length > 0 
      ? reasoningParts.join(', ')
      : `names ${Math.round((similarities.firstName + similarities.lastName) / 2 * 100)}% similar`;

    return { confidence, matchingFields, reasoning };
  }

  /**
   * Calculate enhanced string similarity using multiple algorithms
   */
  calculateSimilarity(str1: string, str2: string): number {
    if (!str1 || !str2) return 0;
    if (str1.toLowerCase() === str2.toLowerCase()) return 1;

    const normalizedStr1 = str1.toLowerCase().trim();
    const normalizedStr2 = str2.toLowerCase().trim();

    // Levenshtein distance similarity
    const levenshteinSimilarity = 1 - this.calculateLevenshteinDistance(normalizedStr1, normalizedStr2) /
      Math.max(normalizedStr1.length, normalizedStr2.length);

    // Substring matching bonus
    const substringBonus = (normalizedStr1.includes(normalizedStr2) || normalizedStr2.includes(normalizedStr1)) 
      ? DeduplicationConstants.STRING_SIMILARITY.SUBSTRING_BONUS : 0;

    // Common prefix/suffix similarity
    const prefixSimilarity = this.calculatePrefixSimilarity(normalizedStr1, normalizedStr2);
    const suffixSimilarity = this.calculateSuffixSimilarity(normalizedStr1, normalizedStr2);

    // Nickname matching
    const nicknameBonus = this.calculateNicknameBonus(normalizedStr1, normalizedStr2);

    // Combine all factors
    return Math.min(1, 
      levenshteinSimilarity + 
      substringBonus + 
      prefixSimilarity * DeduplicationConstants.STRING_SIMILARITY.PREFIX_SUFFIX_WEIGHT +
      suffixSimilarity * DeduplicationConstants.STRING_SIMILARITY.PREFIX_SUFFIX_WEIGHT +
      nicknameBonus
    );
  }

  /**
   * Calculate email similarity
   */
  private calculateEmailSimilarity(
    newContact: UnifiedContactFormData,
    existingContact: Contact
  ): number {
    const newEmails = newContact.emails?.map(e => e.value.toLowerCase()) || [];
    const existingEmails: string[] = [];
    
    // Add primary email if exists
    if (existingContact.email) {
      existingEmails.push(existingContact.email.toLowerCase());
    }
    
    // Add emails from array if exists
    if (existingContact.emails && Array.isArray(existingContact.emails)) {
      existingContact.emails.forEach((emailItem: any) => {
        if (typeof emailItem === 'string') {
          existingEmails.push(emailItem.toLowerCase());
        } else if (emailItem && typeof emailItem === 'object') {
          // Handle ContactEmail interface
          if ('email' in emailItem && typeof emailItem.email === 'string') {
            existingEmails.push(emailItem.email.toLowerCase());
          }
          // Handle ContactMethod interface  
          if ('value' in emailItem && typeof emailItem.value === 'string') {
            existingEmails.push(emailItem.value.toLowerCase());
          }
        }
      });
    }

    if (newEmails.length === 0 || existingEmails.length === 0) return 0;

    // Check for exact matches first
    for (const newEmail of newEmails) {
      if (existingEmails.includes(newEmail)) {
        return 1; // Perfect match
      }
    }

    // Check for domain matches
    const newDomains = newEmails.map(email => email.split('@')[1]).filter(Boolean);
    const existingDomains = existingEmails.map(email => email.split('@')[1]).filter(Boolean);

    for (const newDomain of newDomains) {
      if (existingDomains.includes(newDomain)) {
        return 0.6; // Same domain
      }
    }

    return 0;
  }

  /**
   * Calculate phone similarity
   */
  private calculatePhoneSimilarity(
    newContact: UnifiedContactFormData,
    existingContact: Contact
  ): number {
    const normalizePhone = (phone: string) => phone.replace(/\D/g, '');
    
    const newPhones = newContact.phones?.map(p => normalizePhone(p.value)) || [];
    const existingPhones = [
      existingContact.phone ? normalizePhone(existingContact.phone) : '',
      ...(existingContact.phones?.map(p => 
        normalizePhone(typeof p === 'string' ? p : p?.phone || '')
      ) || [])
    ].filter(Boolean);

    if (newPhones.length === 0 || existingPhones.length === 0) return 0;

    // Check for exact matches
    for (const newPhone of newPhones) {
      if (existingPhones.includes(newPhone)) {
        return 1; // Perfect match
      }
      
      // Check for partial matches (last 7 digits for US numbers)
      for (const existingPhone of existingPhones) {
        if (newPhone.length >= 7 && existingPhone.length >= 7) {
          const newLast7 = newPhone.slice(-7);
          const existingLast7 = existingPhone.slice(-7);
          if (newLast7 === existingLast7) {
            return 0.8; // Partial match
          }
        }
      }
    }

    return 0;
  }

  /**
   * Calculate nickname matching bonus
   */
  private calculateNicknameBonus(name1: string, name2: string): number {
    const nicknames = DeduplicationConstants.COMMON_NICKNAMES as Record<string, readonly string[]>;
    
    // Check if either name is a nickname of the other
    for (const [fullName, nickList] of Object.entries(nicknames)) {
      if (name1 === fullName && nickList.includes(name2)) return 0.2;
      if (name2 === fullName && nickList.includes(name1)) return 0.2;
      if (nickList.includes(name1) && nickList.includes(name2)) return 0.3;
    }
    
    return 0;
  }

  /**
   * Calculate prefix similarity
   */
  private calculatePrefixSimilarity(str1: string, str2: string): number {
    let commonPrefix = 0;
    const minLength = Math.min(str1.length, str2.length);

    for (let i = 0; i < minLength; i++) {
      if (str1[i] === str2[i]) {
        commonPrefix++;
      } else {
        break;
      }
    }

    return commonPrefix / Math.max(str1.length, str2.length);
  }

  /**
   * Calculate suffix similarity
   */
  private calculateSuffixSimilarity(str1: string, str2: string): number {
    let commonSuffix = 0;
    const minLength = Math.min(str1.length, str2.length);

    for (let i = 1; i <= minLength; i++) {
      if (str1[str1.length - i] === str2[str2.length - i]) {
        commonSuffix++;
      } else {
        break;
      }
    }

    return commonSuffix / Math.max(str1.length, str2.length);
  }

  /**
   * Calculate Levenshtein distance
   */
  private calculateLevenshteinDistance(str1: string, str2: string): number {
    if (str1.length === 0) return str2.length;
    if (str2.length === 0) return str1.length;

    const matrix: number[][] = [];
    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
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

    return matrix[str2.length][str1.length];
  }
}