import { Contact } from '../../../types';
import { UnifiedContactFormData } from '../../../renderer/src/types/UnifiedContactModal';
import { IContactFilter } from './interfaces';
import { DeduplicationConstants } from './constants';
import { logger } from '../../../utils/logger';

/**
 * Service for filtering and sampling contacts for deduplication analysis
 * Implements intelligent contact selection to optimize performance
 */
export class ContactFilter implements IContactFilter {
  /**
   * Get relevant contacts for deduplication analysis
   */
  async getRelevantContacts(
    contactData: UnifiedContactFormData,
    allContacts: Contact[],
    maxContacts: number
  ): Promise<Contact[]> {
    try {
      // If we have a small database, analyze all contacts
      if (allContacts.length <= maxContacts) {
        logger.debug('ContactFilter: Analyzing all contacts', {
          totalContacts: allContacts.length
        });
        return allContacts;
      }

      // For larger databases, use intelligent sampling
      const relevantContacts = await this.getIntelligentContactSample(
        contactData,
        allContacts,
        maxContacts
      );

      logger.info('ContactFilter: Intelligent sampling completed', {
        inputContact: {
          firstName: contactData.firstName,
          lastName: contactData.lastName
        },
        totalContacts: allContacts.length,
        relevantContactsFound: relevantContacts.length,
        sampleContacts: relevantContacts.slice(0, 5).map(c => ({
          id: c.id,
          name: `${c.first_name} ${c.last_name}`
        }))
      });

      return relevantContacts;
    } catch (error) {
      logger.error('ContactFilter: Failed to get relevant contacts', { error });
      return [];
    }
  }

  /**
   * Filter contacts by specific criteria
   */
  filterByCriteria(
    contacts: Contact[],
    criteria: {
      nameMatch?: boolean;
      emailDomainMatch?: boolean;
      companyMatch?: boolean;
    }
  ): Contact[] {
    return contacts.filter(contact => {
      if (criteria.nameMatch && (!contact.first_name || !contact.last_name)) {
        return false;
      }
      if (criteria.emailDomainMatch && !contact.email && !contact.emails?.length) {
        return false;
      }
      if (criteria.companyMatch && !contact.company) {
        return false;
      }
      return true;
    });
  }

  /**
   * Get intelligent sample of contacts for analysis
   */
  private async getIntelligentContactSample(
    contactData: UnifiedContactFormData,
    allContacts: Contact[],
    maxContacts: number
  ): Promise<Contact[]> {
    const relevantContacts: Contact[] = [];

    logger.debug('ContactFilter: Starting intelligent sampling', {
      totalContacts: allContacts.length,
      targetContact: {
        firstName: contactData.firstName,
        lastName: contactData.lastName
      }
    });

    // 1. Exact name matches (highest priority)
    const exactNameMatches = this.findExactNameMatches(contactData, allContacts);
    relevantContacts.push(...exactNameMatches);
    logger.debug('ContactFilter: Exact name matches', { count: exactNameMatches.length });

    // 2. Fuzzy name matches (high priority)
    if (relevantContacts.length < maxContacts) {
      const fuzzyNameMatches = this.findFuzzyNameMatches(
        contactData,
        allContacts,
        relevantContacts
      );
      relevantContacts.push(...fuzzyNameMatches);
      logger.debug('ContactFilter: Fuzzy name matches', { count: fuzzyNameMatches.length });
    }

    // 3. Email domain matches (medium priority)
    if (relevantContacts.length < maxContacts && contactData.emails?.length > 0) {
      const emailDomainMatches = this.findEmailDomainMatches(
        contactData,
        allContacts,
        relevantContacts
      );
      relevantContacts.push(...emailDomainMatches);
      logger.debug('ContactFilter: Email domain matches', { count: emailDomainMatches.length });
    }

    // 4. Company matches (medium priority)
    if (relevantContacts.length < maxContacts && contactData.company) {
      const companyMatches = this.findCompanyMatches(
        contactData,
        allContacts,
        relevantContacts
      );
      relevantContacts.push(...companyMatches);
      logger.debug('ContactFilter: Company matches', { count: companyMatches.length });
    }

    // 5. Random sample from remaining contacts (for broader coverage)
    if (relevantContacts.length < maxContacts) {
      const remainingContacts = allContacts.filter(
        contact => !relevantContacts.find(c => c.id === contact.id)
      );

      const sampleSize = Math.max(0, maxContacts - relevantContacts.length);
      const randomSample = this.getRandomSample(remainingContacts, sampleSize);
      relevantContacts.push(...randomSample);
      logger.debug('ContactFilter: Random sample', { count: randomSample.length });
    }

    return relevantContacts.slice(0, maxContacts);
  }

  /**
   * Find exact name matches
   */
  private findExactNameMatches(
    contactData: UnifiedContactFormData,
    allContacts: Contact[]
  ): Contact[] {
    return allContacts.filter(contact => {
      const firstNameMatch =
        contact.first_name?.toLowerCase() === contactData.firstName?.toLowerCase();
      const lastNameMatch =
        contact.last_name?.toLowerCase() === contactData.lastName?.toLowerCase();
      return firstNameMatch && lastNameMatch;
    });
  }

  /**
   * Find fuzzy name matches using Levenshtein distance
   */
  private findFuzzyNameMatches(
    contactData: UnifiedContactFormData,
    allContacts: Contact[],
    excludeContacts: Contact[]
  ): Contact[] {
    const excludeIds = new Set(excludeContacts.map(c => c.id));

    return allContacts.filter(contact => {
      if (excludeIds.has(contact.id)) return false;

      const firstNameSimilar = this.isNameSimilar(
        contactData.firstName || '',
        contact.first_name || '',
        DeduplicationConstants.STRING_SIMILARITY.FIRSTNAME_MAX_DISTANCE
      );

      const lastNameSimilar = this.isNameSimilar(
        contactData.lastName || '',
        contact.last_name || '',
        DeduplicationConstants.STRING_SIMILARITY.LASTNAME_MAX_DISTANCE
      );

      return firstNameSimilar || lastNameSimilar;
    });
  }

  /**
   * Find contacts with matching email domains
   */
  private findEmailDomainMatches(
    contactData: UnifiedContactFormData,
    allContacts: Contact[],
    excludeContacts: Contact[]
  ): Contact[] {
    const excludeIds = new Set(excludeContacts.map(c => c.id));
    const emailDomains = contactData.emails
      ?.filter(e => e.value?.includes('@'))
      .map(e => e.value.split('@')[1])
      .filter(Boolean) || [];

    if (emailDomains.length === 0) return [];

    return allContacts.filter(contact => {
      if (excludeIds.has(contact.id)) return false;

      // Check primary email
      if (contact.email?.includes('@')) {
        const contactDomain = contact.email.split('@')[1];
        if (emailDomains.includes(contactDomain)) return true;
      }

      // Check additional emails
      if (contact.emails?.length) {
        return contact.emails.some(emailObj => {
          const email = typeof emailObj === 'string' ? emailObj : emailObj.email;
          if (email?.includes('@')) {
            const contactDomain = email.split('@')[1];
            return emailDomains.includes(contactDomain);
          }
          return false;
        });
      }

      return false;
    });
  }

  /**
   * Find contacts with similar company names
   */
  private findCompanyMatches(
    contactData: UnifiedContactFormData,
    allContacts: Contact[],
    excludeContacts: Contact[]
  ): Contact[] {
    const excludeIds = new Set(excludeContacts.map(c => c.id));
    const targetCompany = contactData.company?.toLowerCase();

    if (!targetCompany) return [];

    return allContacts.filter(contact => {
      if (excludeIds.has(contact.id)) return false;

      const contactCompany = contact.company?.toLowerCase();
      if (!contactCompany) return false;

      // Simple fuzzy company matching
      return (
        contactCompany.includes(targetCompany) ||
        targetCompany.includes(contactCompany) ||
        this.calculateSimpleLevenshtein(targetCompany, contactCompany) <= 3
      );
    });
  }

  /**
   * Check if two names are similar using Levenshtein distance
   */
  private isNameSimilar(name1: string, name2: string, maxDistance: number): boolean {
    if (!name1 || !name2) return false;

    const distance = this.calculateSimpleLevenshtein(
      name1.toLowerCase(),
      name2.toLowerCase()
    );

    return distance <= maxDistance;
  }

  /**
   * Get random sample from array
   */
  private getRandomSample<T>(array: T[], size: number): T[] {
    if (size >= array.length) return array;

    const shuffled = [...array].sort(() => 0.5 - Math.random());
    return shuffled.slice(0, size);
  }

  /**
   * Calculate simple Levenshtein distance
   */
  private calculateSimpleLevenshtein(str1: string, str2: string): number {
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