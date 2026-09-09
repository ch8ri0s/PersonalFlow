// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Deduplication Strategy
 *
 * Implements a 3-step contact deduplication approach:
 *
 * **Step 1: Fuzzy Matching (Jaro-Winkler)**
 * - Character-level similarity for typo detection
 *
 * **Step 2: Phonetic Matching (Double Metaphone)**
 * - Sound-based similarity for name variations
 *
 * **Step 3: Full-Name Similarity**
 * - Compares concatenated full names (swaps / initials)
 *
 * Scoring and phonetic helpers live under `./scoring/`; property accessors
 * under `./contact/` (Phase 3 maintainability split).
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
import {
  normalizeField,
  extractPrimaryEmail,
  extractPrimaryPhone,
  collectAllEmails,
  collectAllPhones,
} from './contact/contactPropertyAccess';
import { scoreContactComposite } from './scoring/contactCompositeScore';

export { normalizeField } from './contact/contactPropertyAccess';

/**
 * Contact deduplication strategy implementation
 */
export class ContactDeduplicationStrategy implements DeduplicationStrategy<Entity> {
  public readonly entityType = 'Contact';

  private readonly emailNormalizer = new EmailNormalizer();
  private readonly nameNormalizer = new NameNormalizer();
  private readonly phoneNormalizer = new PhoneNormalizer();

  private readonly fieldWeights: FieldWeights = {
    email: 0.35,
    phone: 0.15,
    firstName: 0.2,
    lastName: 0.2,
    company: 0.1,
  };

  private normalizeContactFields(
    properties: Record<string, unknown>,
    emailAddress: string | undefined,
    phoneNumber: string | undefined
  ): Record<string, string> {
    const normalizedFields: Record<string, string> = {};

    const email = normalizeField(emailAddress, (v) => v.toLowerCase());
    if (email !== undefined) normalizedFields.email = email;

    const phone = normalizeField(phoneNumber, normalizePhone);
    if (phone !== undefined) normalizedFields.phone = phone;

    const firstName = normalizeField(
      properties.first_name as string | undefined,
      (v) => this.nameNormalizer.normalize(v)
    );
    if (firstName !== undefined) normalizedFields.firstName = firstName;

    const lastName = normalizeField(
      properties.last_name as string | undefined,
      (v) => this.nameNormalizer.normalize(v)
    );
    if (lastName !== undefined) normalizedFields.lastName = lastName;

    const company = normalizeField(
      properties.company as string | undefined,
      normalizeCompanyName
    );
    if (company !== undefined) normalizedFields.company = company;

    return normalizedFields;
  }

  normalizeEntity(entity: Entity): NormalizedEntityWithDedupeKeys {
    const properties = (entity.properties || {}) as Record<string, unknown>;

    const emailAddress = extractPrimaryEmail(properties);
    const phoneNumber = extractPrimaryPhone(properties);
    const normalizedFields = this.normalizeContactFields(
      properties,
      emailAddress,
      phoneNumber
    );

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

    const dedupeKeys = this.buildDedupeKeys(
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

  private buildDedupeKeys(
    properties: Record<string, unknown>,
    primaryEmail: string | undefined,
    primaryPhone: string | undefined
  ) {
    const normalizedEmail = primaryEmail
      ? this.emailNormalizer.normalize(primaryEmail)
      : '';
    const normalizedPhone = primaryPhone
      ? this.phoneNormalizer.normalize(primaryPhone)
      : '';

    const allEmails = collectAllEmails(properties, primaryEmail);
    const allPhones = collectAllPhones(properties, primaryPhone);
    const normalizedEmails = this.emailNormalizer.normalizeAllUnique(allEmails);
    const normalizedPhones = this.phoneNormalizer.normalizeAllUnique(allPhones);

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

  calculateSimilarity(entity1: Entity, entity2: Entity): SimilarityScore {
    return this.calculateSimilarityFromNormalized(
      this.normalizeEntity(entity1),
      this.normalizeEntity(entity2)
    );
  }

  calculateSimilarityFromNormalized(
    normalized1: NormalizedEntity,
    normalized2: NormalizedEntity
  ): SimilarityScore {
    return scoreContactComposite(normalized1, normalized2, this.fieldWeights);
  }

  getFieldWeights(): FieldWeights {
    return { ...this.fieldWeights };
  }

  getBlockingKeys(entity: Entity): string[] {
    return this.normalizeEntity(entity).blockingKeys;
  }
}
