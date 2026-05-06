// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Info Entity Factory sub-service.
 *
 * Owns the three "create a single contact-info entity" helpers extracted
 * from the monolithic `ContactRelationService` in Phase 2.5a:
 *   - createEmailEntity
 *   - createPhoneEntity   (normalizes to E.164 before persisting)
 *   - createVideoAccountEntity
 *
 * Behavior, logging, error wrapping, and method signatures are preserved
 * verbatim — this is a structural move only. `entityService` stays as
 * `any` until Phase 3.1 narrows it to the facade type.
 */

import type { Entity } from '../../../EntityService.types';
import { logger } from '../../../../../utils/logger';
import { DatabaseError } from '../../../../../utils/errors';
import { normalizePhoneToE164 } from '../../../contacts/phoneNumberUtils';
import type { ContactInfoEntityFactoryServices } from './ContactInfoEntityFactory.types';

export class ContactInfoEntityFactory {
  private readonly entityService: any;

  constructor(services: ContactInfoEntityFactoryServices) {
    this.entityService = services.entityService;
  }

  /**
   * Helper: Create email entity
   */
  async createEmailEntity(emailData: any, userId?: string): Promise<Entity> {
    const result = await this.entityService.createEntity({
      type: 'Email',
      name: emailData.address,
      data: {
        address: emailData.address,
        type: emailData.type || 'work',
        is_verified: emailData.is_verified || false,
      },
      userId,
    });

    if (!result.success) {
      logger.error('Failed to create email entity in helper method', {
        emailAddress: emailData.address,
        operation: 'createEmailEntity',
        error: result.error,
      });
      throw new DatabaseError(`Failed to create email: ${result.error}`, {
        emailAddress: emailData.address,
        operation: 'createEmailEntity',
        error: result.error,
      });
    }

    return result.data!;
  }

  /**
   * Helper: Create phone entity.
   *
   * Normalizes the raw number to E.164 before persisting so that
   * formatting differences ("077 435 39 34" vs "+41 77 435 39 34") do
   * not produce duplicate Phone entities or break phone-based dedup.
   * The parsed country (ISO-3166) is stored on the entity; the original
   * raw input is kept in `original_number` for audit.
   */
  async createPhoneEntity(phoneData: any, userId?: string): Promise<Entity> {
    const normalized = normalizePhoneToE164(
      phoneData.number,
      phoneData.country_code
    );

    const number = normalized?.e164 ?? phoneData.number;
    const country = normalized?.country ?? phoneData.country_code;

    const result = await this.entityService.createEntity({
      type: 'Phone',
      name: number,
      data: {
        number,
        type: phoneData.type || 'work',
        country: country ?? undefined,
        // Back-compat: preserve country_code for older consumers still
        // reading it off entity props.
        country_code: country ?? undefined,
        // Original user input kept for audit when normalization failed
        // or when legacy code round-trips.
        original_number:
          normalized && normalized.e164 !== phoneData.number
            ? phoneData.number
            : undefined,
      },
      userId,
    });

    if (!result.success) {
      logger.error('Failed to create phone entity in helper method', {
        phoneNumber: phoneData.number,
        operation: 'createPhoneEntity',
        error: result.error,
      });
      throw new DatabaseError(`Failed to create phone: ${result.error}`, {
        phoneNumber: phoneData.number,
        operation: 'createPhoneEntity',
        error: result.error,
      });
    }

    return result.data!;
  }

  /**
   * Helper: Create video account entity
   */
  async createVideoAccountEntity(
    videoData: any,
    userId?: string
  ): Promise<Entity> {
    const result = await this.entityService.createEntity({
      type: 'VideoConferenceAccount',
      name: `${videoData.platform}: ${videoData.account_id}`,
      data: {
        platform: videoData.platform,
        account_id: videoData.account_id,
        personal_link: videoData.personal_link,
        display_name: videoData.display_name,
        type: videoData.type || 'work',
        is_active: true,
      },
      userId,
    });

    if (!result.success) {
      logger.error('Failed to create video account entity in helper method', {
        platform: videoData.platform,
        accountId: videoData.account_id,
        operation: 'createVideoAccountEntity',
        error: result.error,
      });
      throw new DatabaseError(
        `Failed to create video account: ${result.error}`,
        {
          platform: videoData.platform,
          accountId: videoData.account_id,
          operation: 'createVideoAccountEntity',
          error: result.error,
        }
      );
    }

    return result.data!;
  }
}
