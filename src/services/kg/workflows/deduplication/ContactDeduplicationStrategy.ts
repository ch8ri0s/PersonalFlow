// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Deduplication Strategy
 *
 * Implements a 3-step contact deduplication approach:
 *
 * **Step 1: Fuzzy Matching (Jaro-Winkler)**
 * - Character-level similarity for typo detection
 * - Handles transpositions, insertions, deletions
 * - Example: "Fedrer" vs "Federer" = 92% similarity
 *
 * **Step 2: Phonetic Matching (Double Metaphone)**
 * - Sound-based similarity for name variations
 * - Handles spelling variations that sound the same
 * - Example: "Stephen" vs "Steven" = exact phonetic match
 *
 * **Step 3: Full-Name Similarity**
 * - Compares concatenated full names
 * - Catches cases where first/last names are swapped or combined
 * - Example: "J. Smith" vs "John Smith" = high similarity
 *
 * The final score combines all three methods with configurable weights.
 *
 * @module deduplication/ContactDeduplicationStrategy
 */

import type { Entity } from '../../../../types/kg';
import type {
  DeduplicationStrategy,
  NormalizedEntity,
  NormalizedEntityWithDedupeKeys,
  SimilarityScore,
  FieldWeights,
} from './interfaces';
import {
  normalizePhone,
  normalizeCompanyName,
} from '../../../../utils/normalizationUtils';
import { generateBlockingKeys } from '../../../../utils/helpers/blockingKeys';
import {
  generatePrimaryDedupeKey,
  generateDedupeKeys,
  generateDedupeKey,
} from '../../../../utils/hashUtils';
import { normalizeLinkedInUrlOrNull } from '../../../../shared/linkedin/normalizeUrl';
import {
  EmailNormalizer,
  NameNormalizer,
  PhoneNormalizer,
} from '../../../../shared/matching/normalize';
import * as fuzz from 'fuzzball';

/**
 * Double Metaphone phonetic encoding
 * Returns primary and alternate phonetic codes for a name
 *
 * Note: Well-known phonetic algorithm with inherent complexity
 */
// eslint-disable-next-line complexity, sonarjs/cognitive-complexity
function doubleMetaphone(str: string): [string, string] {
  if (!str) return ['', ''];

  const input = str.toUpperCase().replaceAll(/[^A-Z]/g, '');
  if (!input) return ['', ''];

  let primary = '';
  let alternate = '';
  let current = 0;

  // Simplified Double Metaphone implementation for common name patterns
  const vowels = 'AEIOU';
  const softConsonants: Record<string, string> = {
    B: 'P',
    C: 'K',
    D: 'T',
    F: 'F',
    G: 'K',
    H: '',
    J: 'J',
    K: 'K',
    L: 'L',
    M: 'M',
    N: 'N',
    P: 'P',
    Q: 'K',
    R: 'R',
    S: 'S',
    T: 'T',
    V: 'F',
    W: '',
    X: 'KS',
    Y: '',
    Z: 'S',
  };

  // Handle special starting patterns
  if (
    input.startsWith('KN') ||
    input.startsWith('GN') ||
    input.startsWith('PN')
  ) {
    current = 1;
  } else if (input.startsWith('WR')) {
    primary += 'R';
    alternate += 'R';
    current = 2;
  } else if (input.startsWith('X')) {
    primary += 'S';
    alternate += 'S';
    current = 1;
  }

  while (current < input.length && primary.length < 4) {
    const char = input[current];
    const next = input[current + 1] || '';

    if (vowels.includes(char)) {
      if (current === 0) {
        primary += 'A';
        alternate += 'A';
      }
      current++;
      continue;
    }

    // Special cases
    if (char === 'C') {
      if (next === 'H') {
        primary += 'X';
        alternate += 'X';
        current += 2;
        continue;
      } else if (next === 'I' || next === 'E' || next === 'Y') {
        primary += 'S';
        alternate += 'S';
        current += 2;
        continue;
      }
    }

    if (char === 'G') {
      if (next === 'H') {
        current += 2;
        continue;
      } else if (next === 'N') {
        primary += 'N';
        alternate += 'N';
        current += 2;
        continue;
      }
    }

    if (char === 'P' && next === 'H') {
      primary += 'F';
      alternate += 'F';
      current += 2;
      continue;
    }

    if (char === 'S' && next === 'H') {
      primary += 'X';
      alternate += 'X';
      current += 2;
      continue;
    }

    if (char === 'T' && next === 'H') {
      primary += '0';
      alternate += 'T';
      current += 2;
      continue;
    }

    // Handle double letters
    if (char === next) {
      current++;
      continue;
    }

    // Default consonant handling
    const code = softConsonants[char] || '';
    if (code) {
      primary += code;
      alternate += code;
    }
    current++;
  }

  return [primary.slice(0, 4), alternate.slice(0, 4) || primary.slice(0, 4)];
}

/**
 * Calculate phonetic similarity between two strings
 * Returns 1.0 for exact phonetic match, 0.5 for alternate match, 0 otherwise
 */
function phoneticSimilarity(str1: string, str2: string): number {
  if (!str1 || !str2) return 0;

  const [primary1, alt1] = doubleMetaphone(str1);
  const [primary2, alt2] = doubleMetaphone(str2);

  // Exact primary match
  if (primary1 && primary2 && primary1 === primary2) return 1.0;

  // Alternate matches
  if (primary1 && alt2 && primary1 === alt2) return 0.8;
  if (alt1 && primary2 && alt1 === primary2) return 0.8;
  if (alt1 && alt2 && alt1 === alt2) return 0.7;

  return 0;
}

/**
 * Contact deduplication strategy implementation
 *
 * Uses a 3-step approach:
 * 1. Fuzzy matching (Jaro-Winkler) - 50% weight for names
 * 2. Phonetic matching (Double Metaphone) - 30% weight for names
 * 3. Full-name similarity - 20% weight for names
 *
 * Field weights:
 * - Email: 35% (most reliable identifier)
 * - Phone: 15%
 * - First Name: 20%
 * - Last Name: 20%
 * - Company: 10%
 *
 * Blocking keys:
 * - email_domain:{domain}
 * - phone_area:{area_code}
 * - lastname_initial:{letter}
 */
export class ContactDeduplicationStrategy implements DeduplicationStrategy<Entity> {
  public readonly entityType = 'Contact';

  /** Email normalizer for consistent hash key generation */
  private readonly emailNormalizer = new EmailNormalizer();

  /** Name normalizer for accent stripping, title removal, and consistent comparison */
  private readonly nameNormalizer = new NameNormalizer();

  /** Phone normalizer for consistent hash key generation */
  private readonly phoneNormalizer = new PhoneNormalizer();

  /**
   * Field weights for contact similarity scoring
   * Must sum to 1.0 for normalized scoring
   */
  private readonly fieldWeights: FieldWeights = {
    email: 0.35,
    phone: 0.15,
    firstName: 0.2,
    lastName: 0.2,
    company: 0.1,
  };

  /**
   * Normalize a single field value
   *
   * Helper method to eliminate code duplication in normalizeEntity.
   * Handles null/undefined values and preserves empty strings.
   *
   * @param value - Field value to normalize (can be null/undefined)
   * @param normalizer - Function to apply for normalization
   * @returns Normalized value, undefined for null/undefined, or empty string preserved
   *
   * @example
   * normalizeField('HELLO', v => v.toLowerCase()) // 'hello'
   * normalizeField('', v => v.toLowerCase())      // ''
   * normalizeField(null, v => v.toLowerCase())    // undefined
   */
  private normalizeField<T>(
    value: T | null | undefined,
    normalizer: (v: T) => string
  ): string | undefined {
    // Return undefined for null or undefined
    if (value === null || value === undefined) {
      return undefined;
    }

    // Preserve empty strings without normalization
    if (value === '') {
      return '';
    }

    // Apply normalizer to non-empty values
    return normalizer(value);
  }

  /**
   * Extract primary email address from emails array
   * Database schema uses: { address: string, is_primary: boolean, type: string }
   */
  private extractPrimaryEmail(
    properties: Record<string, any>
  ): string | undefined {
    // Fallback to direct email property (used by test fixtures and some integrations)
    if (properties.email && typeof properties.email === 'string') {
      return properties.email;
    }
    const emailArray = properties.emails || [];
    // Support both camelCase (isPrimary) and snake_case (is_primary) for compatibility
    const primaryEmailObj =
      emailArray.find((e: any) => e.is_primary || e.isPrimary) || emailArray[0];
    // Support both 'address' (database schema) and 'value' (legacy) field names
    return primaryEmailObj?.address || primaryEmailObj?.value;
  }

  /**
   * Extract primary phone number from phones array
   * Database schema uses: { number: string, is_primary: boolean, type: string }
   */
  private extractPrimaryPhone(
    properties: Record<string, any>
  ): string | undefined {
    // Fallback to direct phone property (used by test fixtures and some integrations)
    if (properties.phone && typeof properties.phone === 'string') {
      return properties.phone;
    }
    const phoneArray = properties.phones || [];
    // Support both camelCase (isPrimary) and snake_case (is_primary) for compatibility
    const primaryPhoneObj =
      phoneArray.find((p: any) => p.is_primary || p.isPrimary) || phoneArray[0];
    // Support both 'number' (database schema) and 'value' (legacy) field names
    return primaryPhoneObj?.number || primaryPhoneObj?.value;
  }

  /**
   * Normalize contact fields and add to normalized fields object
   */
  private normalizeContactFields(
    properties: Record<string, any>,
    emailAddress: string | undefined,
    phoneNumber: string | undefined
  ): Record<string, any> {
    const normalizedFields: Record<string, any> = {};

    // Normalize email (lowercase)
    const email = this.normalizeField(emailAddress, (v) => v.toLowerCase());
    if (email !== undefined) normalizedFields.email = email;

    // Normalize phone (digits only)
    const phone = this.normalizeField(phoneNumber, normalizePhone);
    if (phone !== undefined) normalizedFields.phone = phone;

    // Normalize first name (accent stripping, title removal, lowercase)
    const firstName = this.normalizeField(properties.first_name, (v) =>
      this.nameNormalizer.normalize(v)
    );
    if (firstName !== undefined) normalizedFields.firstName = firstName;

    // Normalize last name (accent stripping, title removal, lowercase)
    const lastName = this.normalizeField(properties.last_name, (v) =>
      this.nameNormalizer.normalize(v)
    );
    if (lastName !== undefined) normalizedFields.lastName = lastName;

    // Normalize company name (strip suffixes, lowercase)
    const company = this.normalizeField(
      properties.company,
      normalizeCompanyName
    );
    if (company !== undefined) normalizedFields.company = company;

    return normalizedFields;
  }

  /**
   * Normalize a contact entity for comparison
   *
   * Normalizes:
   * - Email to lowercase
   * - Phone to digits only
   * - Names to lowercase
   * - Company name (strip legal suffixes)
   *
   * Also generates hash-based dedupe keys for O(1) exact-match detection.
   *
   * @param entity - Contact entity to normalize
   * @returns Normalized entity with blocking keys and dedupe keys
   */
  normalizeEntity(entity: Entity): NormalizedEntityWithDedupeKeys {
    const properties = entity.properties || {};

    // Extract primary email and phone
    const emailAddress = this.extractPrimaryEmail(properties);
    const phoneNumber = this.extractPrimaryPhone(properties);

    // Normalize all contact fields
    const normalizedFields = this.normalizeContactFields(
      properties,
      emailAddress,
      phoneNumber
    );

    // Generate blocking keys
    const blockingKeys = generateBlockingKeys(
      {
        properties: {
          email: emailAddress,
          phone: phoneNumber,
          last_name: properties.last_name,
          linkedin_url: properties.linkedin_url,
        },
      },
      'Contact'
    );

    // Generate hash-based dedupe keys for O(1) exact-match detection
    const dedupeKeys = this.generateDedupeKeys(
      properties,
      emailAddress,
      phoneNumber
    );

    return {
      id: entity.id,
      type: this.entityType,
      normalizedFields,
      blockingKeys,
      originalEntity: entity,
      dedupeKeys,
    };
  }

  /**
   * Generate hash-based dedupe keys for O(1) exact-match detection
   *
   * @param properties - Entity properties
   * @param primaryEmail - Primary email address (optional)
   * @param primaryPhone - Primary phone number (optional)
   * @returns DedupeKeySet for hash-based lookup
   */
  private generateDedupeKeys(
    properties: Record<string, any>,
    primaryEmail: string | undefined,
    primaryPhone: string | undefined
  ) {
    // Normalize email and phone for consistent hashing
    const normalizedEmail = primaryEmail
      ? this.emailNormalizer.normalize(primaryEmail)
      : '';
    const normalizedPhone = primaryPhone
      ? this.phoneNormalizer.normalize(primaryPhone)
      : '';

    // Collect all emails and phones for individual key generation
    const allEmails = this.collectAllEmails(properties, primaryEmail);
    const allPhones = this.collectAllPhones(properties, primaryPhone);

    // Normalize all values for consistent hashing
    const normalizedEmails = this.emailNormalizer.normalizeAllUnique(allEmails);
    const normalizedPhones = this.phoneNormalizer.normalizeAllUnique(allPhones);

    // Story 50.2: hash the canonical LinkedIn URL (same computation as
    // DedupeKeyService so both key-generation paths agree).
    const canonicalUrl = properties.linkedin_url
      ? normalizeLinkedInUrlOrNull(String(properties.linkedin_url))
      : null;

    return {
      primary_key: generatePrimaryDedupeKey(normalizedEmail, normalizedPhone),
      email_keys: generateDedupeKeys(normalizedEmails),
      phone_keys: generateDedupeKeys(normalizedPhones),
      linkedin_url_key: canonicalUrl ? generateDedupeKey(canonicalUrl) : '',
      generated_at: new Date().toISOString(),
    };
  }

  /**
   * Collect all email addresses from entity properties
   */
  private collectAllEmails(
    properties: Record<string, any>,
    primaryEmail: string | undefined
  ): string[] {
    const emails: string[] = [];
    if (primaryEmail) emails.push(primaryEmail);
    if (Array.isArray(properties.emails)) emails.push(...properties.emails);
    if (properties.email && properties.email !== primaryEmail)
      emails.push(properties.email);
    return emails.filter(Boolean);
  }

  /**
   * Collect all phone numbers from entity properties
   */
  private collectAllPhones(
    properties: Record<string, any>,
    primaryPhone: string | undefined
  ): string[] {
    const phones: string[] = [];
    if (primaryPhone) phones.push(primaryPhone);
    if (Array.isArray(properties.phones)) phones.push(...properties.phones);
    if (properties.phone && properties.phone !== primaryPhone)
      phones.push(properties.phone);
    return phones.filter(Boolean);
  }

  /**
   * Calculate 3-step name similarity
   *
   * Combines three methods for robust name matching:
   * 1. Fuzzy (Jaro-Winkler): Character-level similarity (50% weight)
   * 2. Phonetic (Double Metaphone): Sound-based matching (30% weight)
   * 3. Token-based: Word overlap for partial matches (20% weight)
   *
   * @param name1 - First name string
   * @param name2 - Second name string
   * @returns Combined similarity score (0-1)
   */
  private calculateNameSimilarity(name1: string, name2: string): number {
    if (!name1 || !name2) return 0;

    // Step 1: Fuzzy matching (Jaro-Winkler) - handles typos
    const fuzzyScore = fuzz.ratio(name1, name2) / 100;

    // Step 2: Phonetic matching - handles spelling variations
    const phonScore = phoneticSimilarity(name1, name2);

    // Step 3: Token-based matching - handles word order variations
    const tokens1 = name1.toLowerCase().split(/\s+/);
    const tokens2 = name2.toLowerCase().split(/\s+/);
    const commonTokens = tokens1.filter((t) => tokens2.includes(t)).length;
    const maxTokens = Math.max(tokens1.length, tokens2.length);
    const tokenScore = maxTokens > 0 ? commonTokens / maxTokens : 0;

    // Combine scores with weights: fuzzy 50%, phonetic 30%, token 20%
    // Use max of fuzzy and phonetic to catch both typos and phonetic matches
    const combinedScore =
      Math.max(fuzzyScore, phonScore) * 0.7 +
      fuzzyScore * 0.1 +
      tokenScore * 0.2;

    return Math.min(1, combinedScore);
  }

  /**
   * Calculate full-name similarity
   *
   * Compares concatenated full names to catch cases where:
   * - First/last names are swapped
   * - Initials are used (e.g., "J. Smith" vs "John Smith")
   * - Names are combined differently
   *
   * @param firstName1 - First name of entity 1
   * @param lastName1 - Last name of entity 1
   * @param firstName2 - First name of entity 2
   * @param lastName2 - Last name of entity 2
   * @returns Full name similarity score (0-1)
   */
  private calculateFullNameSimilarity(
    firstName1: string | undefined,
    lastName1: string | undefined,
    firstName2: string | undefined,
    lastName2: string | undefined
  ): number {
    const fullName1 = `${firstName1 || ''} ${lastName1 || ''}`.trim();
    const fullName2 = `${firstName2 || ''} ${lastName2 || ''}`.trim();

    if (!fullName1 || !fullName2) return 0;

    // Try both orderings (for swapped names)
    const normalOrder = fuzz.ratio(fullName1, fullName2) / 100;

    // Try reversed order for entity 2
    const reversedName2 = `${lastName2 || ''} ${firstName2 || ''}`.trim();
    const reversedOrder = fuzz.ratio(fullName1, reversedName2) / 100;

    // Also try partial ratio for initial matching (e.g., "J. Smith" vs "John Smith")
    const partialScore = fuzz.partial_ratio(fullName1, fullName2) / 100;

    // Return the best match
    return Math.max(normalOrder, reversedOrder, partialScore * 0.9);
  }

  /**
   * Calculate similarity between two contact entities
   *
   * Thin wrapper: normalizes both raw entities (including hash-based dedupe
   * key generation) and delegates the actual scoring to
   * `calculateSimilarityFromNormalized`. Callers that already hold
   * normalized entities (e.g. the Comparison pipeline stage, which receives
   * entities the Preprocessing stage already normalized) should call
   * `calculateSimilarityFromNormalized` directly to avoid repeating
   * normalization work per pair.
   *
   * @param entity1 - First contact entity
   * @param entity2 - Second contact entity
   * @returns Similarity score with field breakdown
   */
  calculateSimilarity(entity1: Entity, entity2: Entity): SimilarityScore {
    return this.calculateSimilarityFromNormalized(
      this.normalizeEntity(entity1),
      this.normalizeEntity(entity2)
    );
  }

  /**
   * Calculate similarity between two ALREADY-normalized contact entities.
   *
   * Uses a 3-step approach for name matching:
   * 1. Fuzzy matching (Jaro-Winkler) - catches typos like "Fedrer" vs "Federer"
   * 2. Phonetic matching (Double Metaphone) - catches "Stephen" vs "Steven"
   * 3. Full-name similarity - catches swapped or combined names
   *
   * Also uses:
   * - Exact matching for email and phone (after normalization)
   * - Fuzzy matching for company names
   * - Weighted average for overall score
   *
   * Does NOT re-normalize and does NOT regenerate dedupe keys (SHA-256
   * hashes) — both inputs are expected to already carry `normalizedFields`
   * from the Preprocessing stage.
   *
   * @param normalized1 - First already-normalized contact entity
   * @param normalized2 - Second already-normalized contact entity
   * @returns Similarity score with field breakdown
   *
   * Note: Multi-field similarity calculation with various algorithms
   */
  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity
  calculateSimilarityFromNormalized(
    normalized1: NormalizedEntity,
    normalized2: NormalizedEntity
  ): SimilarityScore {
    const fieldScores: Record<string, number> = {};
    let weightedSum = 0;
    let totalWeight = 0;

    // Email similarity (exact match after normalization)
    if (
      normalized1.normalizedFields.email &&
      normalized2.normalizedFields.email
    ) {
      const emailScore =
        normalized1.normalizedFields.email ===
        normalized2.normalizedFields.email
          ? 1.0
          : 0.0;
      fieldScores.email = emailScore;
      weightedSum += emailScore * this.fieldWeights.email;
      totalWeight += this.fieldWeights.email;
    }

    // Phone similarity (exact match after normalization)
    if (
      normalized1.normalizedFields.phone &&
      normalized2.normalizedFields.phone
    ) {
      const phoneScore =
        normalized1.normalizedFields.phone ===
        normalized2.normalizedFields.phone
          ? 1.0
          : 0.0;
      fieldScores.phone = phoneScore;
      weightedSum += phoneScore * this.fieldWeights.phone;
      totalWeight += this.fieldWeights.phone;
    }

    // First name similarity (3-step approach: fuzzy + phonetic + token)
    if (
      normalized1.normalizedFields.firstName &&
      normalized2.normalizedFields.firstName
    ) {
      const firstNameScore = this.calculateNameSimilarity(
        normalized1.normalizedFields.firstName,
        normalized2.normalizedFields.firstName
      );
      fieldScores.firstName = firstNameScore;
      weightedSum += firstNameScore * this.fieldWeights.firstName;
      totalWeight += this.fieldWeights.firstName;
    }

    // Last name similarity (3-step approach: fuzzy + phonetic + token)
    if (
      normalized1.normalizedFields.lastName &&
      normalized2.normalizedFields.lastName
    ) {
      const lastNameScore = this.calculateNameSimilarity(
        normalized1.normalizedFields.lastName,
        normalized2.normalizedFields.lastName
      );
      fieldScores.lastName = lastNameScore;
      weightedSum += lastNameScore * this.fieldWeights.lastName;
      totalWeight += this.fieldWeights.lastName;
    }

    // Full name similarity bonus (catches swapped names, initials, etc.)
    const fullNameScore = this.calculateFullNameSimilarity(
      normalized1.normalizedFields.firstName,
      normalized1.normalizedFields.lastName,
      normalized2.normalizedFields.firstName,
      normalized2.normalizedFields.lastName
    );
    if (fullNameScore > 0.8) {
      fieldScores.fullName = fullNameScore;
      // Boost the overall score if full names are very similar
      // This helps catch cases where individual fields don't match well
      // but the full name is clearly the same person
    }

    // Company similarity (fuzzy match)
    if (
      normalized1.normalizedFields.company &&
      normalized2.normalizedFields.company
    ) {
      const companyScore =
        fuzz.ratio(
          normalized1.normalizedFields.company,
          normalized2.normalizedFields.company
        ) / 100;
      fieldScores.company = companyScore;
      weightedSum += companyScore * this.fieldWeights.company;
      totalWeight += this.fieldWeights.company;
    }

    // Calculate overall score as weighted average
    let overall = totalWeight > 0 ? weightedSum / totalWeight : 0;

    // Apply full-name bonus for high similarity full names
    // This ensures "Roger Federer" and "Roger Fedrer" get matched even with
    // strict field-level thresholds
    if (fullNameScore > 0.85) {
      // Boost overall score by up to 15% for very similar full names
      const boost = (fullNameScore - 0.85) * 1.0; // Max 15% boost
      overall = Math.min(1, overall + boost);
    }

    // Apply email-exact-match bonus.
    //
    // Rationale: email addresses are effectively unique identifiers for
    // a person. Two contacts sharing an identical personal email (e.g.
    // "Bob Smith" and "Robert Smith" both at `bob.smith@acme.com`) are
    // almost certainly the same individual, even though the weighted
    // average of email (0.35) + firstName (0.2 × ~0.2) + lastName (0.2)
    // only lands at ~0.79 — below the 0.85 default threshold.
    //
    // To avoid over-clustering unrelated people sharing a generic
    // inbox ("info@acme.com", "support@...", "hello@..."), require
    // some corroborating signal: either lastName similarity ≥ 0.6 or
    // fullName similarity ≥ 0.5. Real nickname/preferred-name pairs
    // (Bob/Robert, Bill/William, Alex/Alexander) virtually always
    // share the last name, so the lastName clause catches them. The
    // fullName clause catches edge cases like romanization variants
    // or prefix/suffix differences.
    //
    // When both conditions hold, boost the overall score to 0.95 —
    // safely above the 0.85 threshold with headroom. If the corroborating
    // signal is absent, leave the score unchanged so generic inboxes
    // stay below threshold.
    if (
      fieldScores.email === 1.0 &&
      ((fieldScores.lastName ?? 0) >= 0.6 || fullNameScore >= 0.5)
    ) {
      overall = Math.max(overall, 0.95);
    }

    // Same-full-name + different-emails bonus.
    //
    // Symmetric counterpart to the email-exact bonus above. That branch
    // catches "same email, different first names" (Bob/Robert at one
    // inbox). This branch catches "same full name, different emails"
    // (one person with personal + work email).
    //
    // Without this, the email weight (0.35) penalty for differing emails
    // can drag overall below the 0.85 threshold even when first_name and
    // last_name are exact matches — e.g. Olivier Schaer at
    // olivier@personalflow.ai vs olivier@schaer.id scored ~0.68 and was
    // silently rejected.
    //
    // Conditions kept tight to avoid over-clustering distinct namesakes:
    //  - fullNameScore === 1.0 (exact first+last; fuzzy matches don't qualify)
    //  - both entities had email AND emails were different
    //    (fieldScores.email === 0.0 means both had email — when one is
    //     missing the field is skipped entirely upstream and never lands
    //     in fieldScores)
    //
    // When both hold, we surface the pair just above threshold (0.87)
    // rather than at high-confidence 0.95. The user reviews and confirms
    // or dismisses — the previous behavior silently dropped these.
    if (fullNameScore === 1 && fieldScores.email === 0) {
      overall = Math.max(overall, 0.87);
    }

    return {
      overall,
      fieldScores,
    };
  }

  /**
   * Get field weights for contact similarity scoring
   *
   * @returns Field weights (sum to 1.0)
   */
  getFieldWeights(): FieldWeights {
    return { ...this.fieldWeights };
  }

  /**
   * Generate blocking keys for a contact entity
   *
   * Generates:
   * - email_domain:{domain} - Group by email domain
   * - phone_area:{area_code} - Group by phone area code
   * - lastname_initial:{letter} - Group by last name first letter
   *
   * @param entity - Contact entity
   * @returns Array of blocking keys
   */
  getBlockingKeys(entity: Entity): string[] {
    const properties = entity.properties || {};

    // Reuse the private extraction methods for consistency
    const emailAddress = this.extractPrimaryEmail(properties);
    const phoneNumber = this.extractPrimaryPhone(properties);

    return generateBlockingKeys(
      {
        properties: {
          email: emailAddress,
          phone: phoneNumber,
          last_name: properties.last_name,
          linkedin_url: properties.linkedin_url,
        },
      },
      'Contact'
    );
  }
}
