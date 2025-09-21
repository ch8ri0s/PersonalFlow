import { Contact } from '../../types';
import {
  UnifiedContactFormData,
  DuplicateCheckResult,
  DuplicateContact
} from '../../renderer/src/types/UnifiedContactModal';
import { ContactService } from '../ContactService';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { DuplicateDecisionEngine, DuplicateAction } from './DuplicateDecisionEngine';
import type { WorkflowOptions } from './StreamlinedContactWorkflow';
import { getDeduplicationConfig, DeduplicationConfig } from '../../config/deduplication.config';

export interface DuplicateCheckWithDecision extends DuplicateCheckResult {
  recommendedAction: DuplicateAction;
  shouldShowMergeScreen: boolean;
  duplicatesForMerge: DuplicateContact[];
}

/**
 * ContactDeduplicationService with built-in fuzzy matching
 * Handles duplicate detection for contacts using string similarity algorithms
 * Now includes backend-driven merge decision logic
 */
export class ContactDeduplicationService {
  private initialized = false;

  constructor(
    private contactService?: ContactService,
    private vectorStoreService?: any,
    private contactVectorDeduplicationService?: any
  ) {
    console.log('ContactDeduplicationService: Constructor called with fuzzy matching support');
  }

  async initialize(): Promise<void> {
    try {
      console.log('ContactDeduplicationService: Initialize method entry');
      console.log('ContactDeduplicationService: Setting initialized flag');
      this.initialized = true;
      console.log('ContactDeduplicationService: Initialize completed successfully');
    } catch (error: any) {
      console.error('ContactDeduplicationService: Initialize failed with error:', error);
      throw error;
    }
  }

  /**
   * Check for duplicates using fuzzy string matching
   */
  async checkForDuplicates(contactData: UnifiedContactFormData): Promise<DuplicateCheckResult> {
    console.log('ContactDeduplicationService: Checking for duplicates', {
      firstName: contactData.firstName,
      lastName: contactData.lastName
    });

    if (!this.contactService) {
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'No contact service available for duplicate checking'
      };
    }

    try {
      // Get all existing contacts
      const contactsResult = await this.contactService.getAll();
      if (!contactsResult.success || !contactsResult.data) {
        return {
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: [],
          reasoning: 'Could not retrieve existing contacts for comparison'
        };
      }

      const existingContacts = contactsResult.data;
      const possibleDuplicates: DuplicateContact[] = [];

      // Check each existing contact for similarity
      for (const existingContact of existingContacts) {
        const similarity = this.calculateContactSimilarity(contactData, existingContact);

        // Use configurable threshold instead of hardcoded 80%
        const config = getDeduplicationConfig();
        if (similarity > config.duplicateThreshold) {
          possibleDuplicates.push({
            id: existingContact.id.toString(),
            name: `${existingContact.first_name} ${existingContact.last_name}`.trim(),
            first_name: existingContact.first_name || '',
            last_name: existingContact.last_name || '',
            job_title: existingContact.job_title || '',
            email: existingContact.email || '',
            phone: existingContact.phone || '',
            company: existingContact.company || '',
            notes: existingContact.notes || '',
            linkedin: existingContact.linkedin || '',
            // Convert single email/phone to array format for compatibility with frontend
            emails: existingContact.email ? [{ email: existingContact.email, is_primary: true }] : [],
            phones: existingContact.phone ? [{ phone: existingContact.phone, is_primary: true, type: 'work' }] : [],
            confidence: similarity,
            matchingFields: this.getMatchingFields(contactData, existingContact, similarity)
          });
        }
      }

      // Sort by confidence (highest first)
      possibleDuplicates.sort((a, b) => b.confidence - a.confidence);

      const hasDuplicates = possibleDuplicates.length > 0;
      const highestConfidence = hasDuplicates ? possibleDuplicates[0].confidence : 0;

      console.log('ContactDeduplicationService: Duplicate check completed', {
        hasDuplicates,
        duplicatesFound: possibleDuplicates.length,
        highestConfidence
      });

      return {
        hasDuplicates,
        confidence: highestConfidence,
        possibleDuplicates,
        reasoning: hasDuplicates
          ? `Found ${possibleDuplicates.length} potential duplicate(s) using fuzzy matching. Highest confidence: ${highestConfidence}%`
          : 'No similar contacts found using fuzzy string matching'
      };

    } catch (error) {
      console.error('ContactDeduplicationService: Error during duplicate check', error);
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'Error occurred during duplicate checking'
      };
    }
  }

  /**
   * Check for duplicates and return backend-driven merge decision
   * Frontend should use this method to get both duplicates and merge decisions
   */
  async checkForDuplicatesWithDecision(
    contactData: UnifiedContactFormData,
    workflowOptions: WorkflowOptions = {}
  ): Promise<DuplicateCheckWithDecision> {
    console.log('ContactDeduplicationService: Checking for duplicates with decision logic', {
      firstName: contactData.firstName,
      lastName: contactData.lastName,
      skipDuplicateCheck: workflowOptions.skipDuplicateCheck
    });

    // If duplicate check is explicitly skipped, return proceed decision
    if (workflowOptions.skipDuplicateCheck) {
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'Duplicate check skipped by user preference',
        recommendedAction: 'proceed',
        shouldShowMergeScreen: false,
        duplicatesForMerge: []
      };
    }

    // Perform regular duplicate check
    const duplicateResult = await this.checkForDuplicates(contactData);

    // Use DuplicateDecisionEngine to determine action
    const recommendedAction = DuplicateDecisionEngine.decideDuplicateAction(duplicateResult, workflowOptions);

    // Format duplicates for frontend merge screen
    const duplicatesForMerge = recommendedAction === 'confirm'
      ? DuplicateDecisionEngine.formatDuplicatesForUI(duplicateResult.possibleDuplicates)
      : [];

    const shouldShowMergeScreen = recommendedAction === 'confirm' && duplicatesForMerge.length > 0;

    console.log('ContactDeduplicationService: Decision computed', {
      hasDuplicates: duplicateResult.hasDuplicates,
      confidence: duplicateResult.confidence,
      recommendedAction,
      shouldShowMergeScreen,
      duplicatesForMergeCount: duplicatesForMerge.length
    });

    return {
      ...duplicateResult,
      recommendedAction,
      shouldShowMergeScreen,
      duplicatesForMerge
    };
  }

  /**
   * Calculate similarity between two contacts using fuzzy string matching
   */
  private calculateContactSimilarity(newContact: UnifiedContactFormData, existingContact: Contact): number {
    let totalScore = 0;
    let weightedTotal = 0;

    // Get configuration for weights
    const config = getDeduplicationConfig();
    const weights = config.fuzzy.fieldWeights;

    // Name similarity (using configured weights)
    const firstNameSimilarity = this.calculateStringSimilarity(
      newContact.firstName?.toLowerCase() || '',
      existingContact.first_name?.toLowerCase() || ''
    );
    const lastNameSimilarity = this.calculateStringSimilarity(
      newContact.lastName?.toLowerCase() || '',
      existingContact.last_name?.toLowerCase() || ''
    );
    // Average the first and last name similarities, but weight first name more for nicknames
    const nameSimilarity = (firstNameSimilarity * 0.7) + (lastNameSimilarity * 0.3);

    // Check what contact methods are available to adjust weights dynamically
    const hasEmailData = (newContact.emails?.length || 0) > 0 && !!existingContact.email;
    const hasPhoneData = (newContact.phones?.length || 0) > 0 && !!existingContact.phone;

    // Dynamic weight adjustment: increase name weight when contact methods are missing
    let nameWeight = 0.6;
    let emailWeight = 0.25;
    let phoneWeight = 0.15;

    if (!hasEmailData && !hasPhoneData) {
      // No contact methods - names become primary indicator
      nameWeight = 0.85;
      emailWeight = 0.0;
      phoneWeight = 0.0;
    } else if (!hasEmailData) {
      // No email - redistribute weight to name and phone
      nameWeight = 0.7;
      emailWeight = 0.0;
      phoneWeight = 0.3;
    } else if (!hasPhoneData) {
      // No phone - redistribute weight to name and email
      nameWeight = 0.7;
      emailWeight = 0.3;
      phoneWeight = 0.0;
    }

    totalScore += (nameSimilarity / 100) * nameWeight;
    weightedTotal += nameWeight;

    // Email similarity (using dynamic weight)
    const newEmails = (newContact.emails || []).map(e => e.value.toLowerCase());
    const existingEmails = existingContact.email ? [existingContact.email.toLowerCase()] : [];

    let emailSimilarity = 0;
    if (newEmails.length > 0 && existingEmails.length > 0) {
      // Check for exact email matches
      const hasExactEmailMatch = newEmails.some(newEmail =>
        existingEmails.some(existingEmail => newEmail === existingEmail)
      );
      if (hasExactEmailMatch) {
        emailSimilarity = 100;
      } else {
        // Check email domain similarity
        const newDomains = newEmails.map(email => email.split('@')[1]).filter(Boolean);
        const existingDomains = existingEmails.map(email => email.split('@')[1]).filter(Boolean);
        const hasSameDomain = newDomains.some(domain => existingDomains.includes(domain));
        if (hasSameDomain) {
          emailSimilarity = 30; // Partial score for same domain
        }
      }
    }
    totalScore += (emailSimilarity / 100) * emailWeight;
    weightedTotal += emailWeight;

    // Phone similarity (using dynamic weight)
    const newPhones = (newContact.phones || []).map(p => this.normalizePhone(p.value));
    const existingPhones = existingContact.phone ? [this.normalizePhone(existingContact.phone)] : [];

    let phoneSimilarity = 0;
    if (newPhones.length > 0 && existingPhones.length > 0) {
      const hasExactPhoneMatch = newPhones.some(newPhone =>
        existingPhones.some(existingPhone => newPhone === existingPhone)
      );
      phoneSimilarity = hasExactPhoneMatch ? 100 : 0;
    }
    totalScore += (phoneSimilarity / 100) * phoneWeight;
    weightedTotal += phoneWeight;

    // Convert to percentage
    const finalScore = weightedTotal > 0 ? (totalScore / weightedTotal) * 100 : 0;
    return Math.round(finalScore);
  }

  /**
   * Calculate string similarity using Levenshtein distance with nickname support
   * This handles cases like "Roger Fedrer" vs "Roger Federer" and "Bob" vs "Robert"
   */
  private calculateStringSimilarity(str1: string, str2: string): number {
    if (str1 === str2) return 100;
    if (!str1 || !str2) return 0;

    // Check for nickname/alias matches first
    const nicknameSimilarity = this.checkNicknameSimilarity(str1, str2);
    if (nicknameSimilarity > 0) return nicknameSimilarity;

    const maxLength = Math.max(str1.length, str2.length);
    if (maxLength === 0) return 100;

    const distance = this.levenshteinDistance(str1, str2);
    const similarity = ((maxLength - distance) / maxLength) * 100;
    return Math.max(0, similarity);
  }

  /**
   * Check if two names are common nicknames/aliases of each other
   */
  private checkNicknameSimilarity(name1: string, name2: string): number {
    const n1 = name1.toLowerCase().trim();
    const n2 = name2.toLowerCase().trim();

    // Handle initials (J. Doe vs John Doe)
    if (this.isInitialMatch(n1, n2)) return 90;

    // Check nickname dictionary
    const nicknames = this.getNicknameGroups();
    for (const group of nicknames) {
      if (group.includes(n1) && group.includes(n2)) {
        return 95; // High confidence for nickname matches
      }
    }

    return 0;
  }

  /**
   * Check if one name is an initial of another (J. vs John, etc.)
   */
  private isInitialMatch(name1: string, name2: string): boolean {
    const short = name1.length < name2.length ? name1 : name2;
    const long = name1.length < name2.length ? name2 : name1;

    // Check if short name is just an initial (1-2 chars possibly followed by .)
    if (short.length <= 2 || (short.length === 3 && short.endsWith('.'))) {
      const initial = short.replace('.', '').toLowerCase();
      return long.toLowerCase().startsWith(initial);
    }

    return false;
  }

  /**
   * Get common nickname groups for matching
   */
  private getNicknameGroups(): string[][] {
    return [
      ['robert', 'rob', 'bob', 'bobby', 'robbie'],
      ['william', 'will', 'bill', 'billy', 'willy', 'liam'],
      ['james', 'jim', 'jimmy', 'jamie'],
      ['john', 'johnny', 'jack', 'jon'],
      ['michael', 'mike', 'micky', 'mick'],
      ['thomas', 'tom', 'tommy'],
      ['richard', 'rick', 'dick', 'richie'],
      ['david', 'dave', 'davey'],
      ['christopher', 'chris', 'christie'],
      ['matthew', 'matt', 'matty'],
      ['daniel', 'dan', 'danny'],
      ['anthony', 'tony'],
      ['mark', 'marc'],
      ['steven', 'steve', 'stevie'],
      ['andrew', 'andy', 'drew'],
      ['joseph', 'joe', 'joey'],
      ['joshua', 'josh'],
      ['kenneth', 'ken', 'kenny'],
      ['kevin', 'kev'],
      ['brian', 'bri'],
      ['george', 'georgie'],
      ['edward', 'ed', 'eddie', 'ted'],
      ['ronald', 'ron', 'ronnie'],
      ['timothy', 'tim', 'timmy'],
      ['jason', 'jase'],
      ['jeffrey', 'jeff', 'geoffrey'],
      ['ryan', 'ry'],
      ['jacob', 'jake'],
      ['gary', 'gar'],
      ['nicholas', 'nick', 'nicky'],
      ['eric', 'rick'],
      ['jonathan', 'jon', 'jonny'],
      ['stephen', 'steve', 'stevie'],
      ['larry', 'lawrence'],
      ['justin', 'just'],
      ['scott', 'scotty'],
      ['brandon', 'bran'],
      ['benjamin', 'ben', 'benny', 'benji'],
      ['samuel', 'sam', 'sammy'],
      ['gregory', 'greg'],
      ['alexander', 'alex', 'al', 'xander'],
      ['patrick', 'pat', 'paddy'],
      ['frank', 'franklin', 'frankie'],
      ['raymond', 'ray'],
      ['jack', 'john', 'jackson'],
      ['dennis', 'denny'],
      ['jerry', 'gerald', 'jeremy'],
      ['tyler', 'ty'],
      ['aaron', 'aron'],
      ['jose', 'joseph'],
      ['henry', 'hank', 'harry'],
      ['adam', 'ad'],
      ['douglas', 'doug'],
      ['nathan', 'nate'],
      ['peter', 'pete'],
      ['zachary', 'zach', 'zack'],
      ['kyle', 'ky'],
      // Common female nicknames
      ['elizabeth', 'liz', 'beth', 'betty', 'libby', 'eliza'],
      ['jennifer', 'jen', 'jenny', 'jenn'],
      ['linda', 'lindy'],
      ['patricia', 'pat', 'patty', 'patti'],
      ['susan', 'sue', 'suzy', 'susie'],
      ['deborah', 'deb', 'debbie', 'debra'],
      ['rachel', 'rach'],
      ['carolyn', 'carol', 'carrie'],
      ['janet', 'jan'],
      ['virginia', 'ginny', 'ginger'],
      ['maria', 'marie'],
      ['heather', 'heath'],
      ['diane', 'di'],
      ['ruth', 'ruthie'],
      ['julie', 'julia', 'jules'],
      ['joyce', 'joy'],
      ['victoria', 'vicky', 'tori'],
      ['kelly', 'kel'],
      ['christina', 'chris', 'christie', 'tina'],
      ['joan', 'joanie'],
      ['evelyn', 'eve', 'evie'],
      ['judith', 'judy', 'judi'],
      ['megan', 'meg'],
      ['cheryl', 'cher'],
      ['andrea', 'andi', 'andy'],
      ['hannah', 'hanna'],
      ['jacqueline', 'jackie', 'jack'],
      ['martha', 'marty'],
      ['gloria', 'glo'],
      ['sara', 'sarah'],
      ['janice', 'jan'],
      ['marie', 'maria'],
      ['madison', 'maddy', 'mad'],
      ['kathryn', 'kate', 'katie', 'kathy', 'kat'],
      ['debra', 'deb', 'debbie'],
      ['rachel', 'rach'],
      ['carolyn', 'carol'],
      ['janet', 'jan'],
      ['catherine', 'cathy', 'cat', 'kate'],
      ['frances', 'fran', 'frannie'],
      ['ann', 'anne', 'annie'],
      ['samantha', 'sam', 'sammy'],
      ['deborah', 'deb', 'debbie'],
      ['rachel', 'rach'],
      ['carolyn', 'carol'],
      ['janet', 'jan'],
      ['virginia', 'ginny'],
      ['maria', 'marie'],
      ['heather', 'heath'],
      ['diane', 'di'],
      ['ruth', 'ruthie'],
      ['julie', 'julia'],
      ['joyce', 'joy'],
      ['victoria', 'vicky'],
      ['kelly', 'kel'],
      ['christina', 'chris', 'tina'],
      ['joan', 'joanie'],
      ['evelyn', 'eve'],
      ['judith', 'judy'],
      ['megan', 'meg'],
      ['cheryl', 'cher'],
      ['andrea', 'andi'],
      ['hannah', 'hanna'],
      ['jacqueline', 'jackie'],
      ['martha', 'marty']
    ];
  }

  /**
   * Calculate Levenshtein distance between two strings
   */
  private levenshteinDistance(str1: string, str2: string): number {
    const matrix: number[][] = [];

    // Initialize first row and column
    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }

    // Fill in the rest of the matrix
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

  /**
   * Normalize phone number for comparison
   */
  private normalizePhone(phone: string): string {
    return phone.replace(/\D/g, ''); // Remove all non-digits
  }

  /**
   * Determine which fields are matching
   */
  private getMatchingFields(newContact: UnifiedContactFormData, existingContact: Contact, similarity: number): string[] {
    const matchingFields: string[] = [];

    // Check name similarity
    const newName = `${newContact.firstName} ${newContact.lastName}`.toLowerCase();
    const existingName = `${existingContact.first_name} ${existingContact.last_name}`.toLowerCase();
    const nameSimilarity = this.calculateStringSimilarity(newName, existingName);

    if (nameSimilarity > 80) {
      matchingFields.push('name');
    }

    // Check email matches
    const newEmails = (newContact.emails || []).map(e => e.value.toLowerCase());
    const existingEmails = existingContact.email ? [existingContact.email.toLowerCase()] : [];

    if (newEmails.some(newEmail => existingEmails.includes(newEmail))) {
      matchingFields.push('email');
    }

    // Check phone matches
    const newPhones = (newContact.phones || []).map(p => this.normalizePhone(p.value));
    const existingPhones = existingContact.phone ? [this.normalizePhone(existingContact.phone)] : [];

    if (newPhones.some(newPhone => existingPhones.includes(newPhone))) {
      matchingFields.push('phone');
    }

    return matchingFields.length > 0 ? matchingFields : ['similarity'];
  }
}