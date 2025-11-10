/**
 * Contact Deduplication Strategy
 *
 * Implements contact-specific deduplication logic including:
 * - Email normalization and exact matching
 * - Phone normalization and exact matching
 * - Name fuzzy matching (Jaro-Winkler)
 * - Company fuzzy matching
 * - Weighted similarity scoring
 *
 * @module deduplication/ContactDeduplicationStrategy
 */

import type { Entity } from '../../../../types/kg';
import type {
  DeduplicationStrategy,
  NormalizedEntity,
  SimilarityScore,
  FieldWeights,
} from './interfaces';
import {
  normalizePhone,
  normalizeCompanyName,
  generateBlockingKeys,
} from '../../../../utils/normalizationUtils';
import * as fuzz from 'fuzzball';

/**
 * Contact deduplication strategy implementation
 *
 * Uses field weights:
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
export class ContactDeduplicationStrategy
  implements DeduplicationStrategy<Entity>
{
  public readonly entityType = 'Contact';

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
   * Normalize a contact entity for comparison
   *
   * Normalizes:
   * - Email to lowercase
   * - Phone to digits only
   * - Names to lowercase
   * - Company name (strip legal suffixes)
   *
   * @param entity - Contact entity to normalize
   * @returns Normalized entity with blocking keys
   */
  normalizeEntity(entity: Entity): NormalizedEntity {
    const properties = entity.properties || {};
    const normalizedFields: Record<string, any> = {};

    // Normalize email (lowercase)
    const email = this.normalizeField(properties.email, (v) => v.toLowerCase());
    if (email !== undefined) normalizedFields.email = email;

    // Normalize phone (digits only)
    const phone = this.normalizeField(properties.phone, normalizePhone);
    if (phone !== undefined) normalizedFields.phone = phone;

    // Normalize first name (lowercase)
    const firstName = this.normalizeField(properties.first_name, (v) =>
      v.toLowerCase()
    );
    if (firstName !== undefined) normalizedFields.firstName = firstName;

    // Normalize last name (lowercase)
    const lastName = this.normalizeField(properties.last_name, (v) =>
      v.toLowerCase()
    );
    if (lastName !== undefined) normalizedFields.lastName = lastName;

    // Normalize company name (strip suffixes, lowercase)
    const company = this.normalizeField(
      properties.company,
      normalizeCompanyName
    );
    if (company !== undefined) normalizedFields.company = company;

    // Generate blocking keys
    const blockingKeys = generateBlockingKeys(
      {
        properties: {
          email: properties.email,
          phone: properties.phone,
          last_name: properties.last_name,
        },
      },
      'Contact'
    );

    return {
      id: entity.id,
      type: this.entityType,
      normalizedFields,
      blockingKeys,
      originalEntity: entity,
    };
  }

  /**
   * Calculate similarity between two contact entities
   *
   * Uses:
   * - Exact matching for email and phone (after normalization)
   * - Fuzzy matching (Jaro-Winkler) for names and company
   * - Weighted average for overall score
   *
   * @param entity1 - First contact entity
   * @param entity2 - Second contact entity
   * @returns Similarity score with field breakdown
   */
  // eslint-disable-next-line complexity
  calculateSimilarity(entity1: Entity, entity2: Entity): SimilarityScore {
    const normalized1 = this.normalizeEntity(entity1);
    const normalized2 = this.normalizeEntity(entity2);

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

    // First name similarity (fuzzy match)
    if (
      normalized1.normalizedFields.firstName &&
      normalized2.normalizedFields.firstName
    ) {
      const firstNameScore =
        fuzz.ratio(
          normalized1.normalizedFields.firstName,
          normalized2.normalizedFields.firstName
        ) / 100;
      fieldScores.firstName = firstNameScore;
      weightedSum += firstNameScore * this.fieldWeights.firstName;
      totalWeight += this.fieldWeights.firstName;
    }

    // Last name similarity (fuzzy match)
    if (
      normalized1.normalizedFields.lastName &&
      normalized2.normalizedFields.lastName
    ) {
      const lastNameScore =
        fuzz.ratio(
          normalized1.normalizedFields.lastName,
          normalized2.normalizedFields.lastName
        ) / 100;
      fieldScores.lastName = lastNameScore;
      weightedSum += lastNameScore * this.fieldWeights.lastName;
      totalWeight += this.fieldWeights.lastName;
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
    const overall = totalWeight > 0 ? weightedSum / totalWeight : 0;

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

    return generateBlockingKeys(
      {
        properties: {
          email: properties.email,
          phone: properties.phone,
          last_name: properties.last_name,
        },
      },
      'Contact'
    );
  }
}
