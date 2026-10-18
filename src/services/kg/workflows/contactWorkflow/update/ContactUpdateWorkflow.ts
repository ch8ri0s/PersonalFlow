// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact update sub-service.
 *
 * Owns `updateContact` (atomic update of contact properties + email/phone/
 * video-account add/remove/update operations + dedupe-key regeneration)
 * extracted from the monolithic `ContactWorkflowService` in Phase 2.4a.
 * Phase 2.4b decomposed the god-method into named private stages
 * (`updateOrFetchContactEntity`, `processEmailOperations`,
 * `processPhoneOperations`, `processVideoAccountOperations`,
 * `regenerateDedupeKeysIfNeeded`); behaviour, logging, span/trace names,
 * and error semantics are preserved verbatim.
 */

import type { ServiceResult } from '../../../../../utils/ServiceResultBuilder';
import type { TransactionManager } from '../../../TransactionManager';
import type { OpikService } from '../../../integrations/OpikService';
import type { DedupeKeyService } from '../../deduplication/DedupeKeyService';
import type { EntityService } from '../../../EntityServiceFacade';
import { logger } from '../../../../../utils/logger';
import { DatabaseError, ValidationError } from '../../../../../utils/errors';
import { normalizePhoneToE164 } from '../../../contacts/phoneNumberUtils';
import type {
  ContactUpdateOptions,
  ContactUpdateResult,
} from '../ContactWorkflowFacade.types';
import type { ContactUpdateWorkflowServices } from './ContactUpdateWorkflow.types';

export class ContactUpdateWorkflow {
  private readonly entityService: EntityService;
  private readonly transactionManager: TransactionManager;
  private readonly contactRelationService: ContactUpdateWorkflowServices['contactRelationService'];
  private readonly opikService?: OpikService;
  private readonly dedupeKeyService?: DedupeKeyService;

  constructor(services: ContactUpdateWorkflowServices) {
    this.entityService = services.entityService;
    this.transactionManager = services.transactionManager;
    this.contactRelationService = services.contactRelationService;
    this.opikService = services.opikService;
    this.dedupeKeyService = services.dedupeKeyService;
  }

  /**
   * Update contact with emails, phones, and video accounts atomically
   */
  async updateContact(
    contactId: string,
    options: ContactUpdateOptions
  ): Promise<ServiceResult<ContactUpdateResult>> {
    const traceId = await this.opikService?.startTrace(
      'contact_update_workflow',
      ContactUpdateWorkflow.buildTraceMetadata(contactId, options)
    );

    try {
      const result = await this.transactionManager.withTransaction(
        async (_tx) => {
          const updateResult: ContactUpdateResult = {
            contact: null as any,
            entities_added: [],
            entities_removed: [],
            entities_updated: [],
            relations_added: [],
            relations_removed: [],
            warnings: [],
          };

          // 1. Update contact entity properties (or fetch current)
          await this.updateOrFetchContactEntity(
            contactId,
            options,
            traceId,
            updateResult
          );

          // 2. Email operations (add / remove / update)
          await this.processEmailOperations(
            contactId,
            options,
            traceId,
            updateResult
          );

          // 3. Phone operations (add / remove / update)
          await this.processPhoneOperations(
            contactId,
            options,
            traceId,
            updateResult
          );

          // 4. Video account operations (add / remove / update)
          await this.processVideoAccountOperations(
            contactId,
            options,
            traceId,
            updateResult
          );

          // 5. Regenerate dedupe keys if emails or phones changed
          await this.regenerateDedupeKeysIfNeeded(
            contactId,
            options,
            traceId,
            updateResult
          );

          return updateResult;
        }
      );

      await this.opikService?.endTrace(traceId!, result);

      return { success: true, data: result };
    } catch (error) {
      await this.opikService?.endTrace(
        traceId!,
        undefined,
        (error as Error).message
      );
      logger.error('Contact update workflow failed:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
        data: undefined,
      };
    }
  }

  /**
   * Stage 1: Update contact entity properties when `contact_data` is
   * provided, otherwise fetch the current contact. Mutates
   * `updateResult.contact` with the resolved entity.
   */
  private async updateOrFetchContactEntity(
    contactId: string,
    options: ContactUpdateOptions,
    traceId: string | undefined,
    updateResult: ContactUpdateResult
  ): Promise<void> {
    if (options.contact_data) {
      const updateSpan = await this.opikService?.startSpan(
        traceId!,
        'update_contact_entity'
      );

      const contactUpdate = await this.entityService.updateEntity({
        id: contactId,
        data: { properties: options.contact_data },
        userId: options.user_id,
        source: options.source,
      });

      await this.opikService?.endSpan(updateSpan!);

      if (!contactUpdate.success) {
        logger.error('Failed to update contact entity', {
          contactId,
          operation: 'updateContact',
          error: contactUpdate.error,
        });
        throw new DatabaseError(
          `Failed to update contact: ${contactUpdate.error}`,
          {
            contactId,
            operation: 'updateContact',
            error: contactUpdate.error,
          }
        );
      }

      updateResult.contact = contactUpdate.data!;
      return;
    }

    // Fetch current contact
    const contactResult = await this.entityService.getEntity(contactId);
    if (!contactResult.success || !contactResult.data) {
      logger.error('Contact not found during update operation', {
        contactId,
        operation: 'updateContact',
      });
      throw new ValidationError(`Contact ${contactId} not found`, {
        contactId,
        operation: 'updateContact',
      });
    }
    updateResult.contact = contactResult.data;
  }

  /**
   * Stage 2: Add / remove / update email entities and their `has_email`
   * relations. Orphaned emails (no remaining relations) are deleted.
   */
  private async processEmailOperations(
    contactId: string,
    options: ContactUpdateOptions,
    traceId: string | undefined,
    updateResult: ContactUpdateResult
  ): Promise<void> {
    const emailSpan = await this.opikService?.startSpan(
      traceId!,
      'email_operations'
    );

    // Add new emails
    if (options.add_emails) {
      for (const emailData of options.add_emails) {
        const emailEntity = await this.contactRelationService.createEmailEntity(
          emailData,
          options.user_id
        );
        updateResult.entities_added.push(emailEntity);

        const relation =
          await this.contactRelationService.createContactRelation(
            contactId,
            emailEntity.id,
            'has_email',
            {
              is_primary: emailData.is_primary || false,
              type: emailData.type || 'work',
            },
            options.user_id
          );
        updateResult.relations_added.push(relation);
      }
    }

    // Remove emails
    if (options.remove_emails) {
      for (const emailId of options.remove_emails) {
        await this.contactRelationService.removeContactRelation(
          contactId,
          emailId,
          'has_email'
        );
        updateResult.relations_removed.push(emailId);

        // Check if email is orphaned (no other relationships)
        const isOrphaned =
          await this.contactRelationService.isEntityOrphaned(emailId);
        if (isOrphaned) {
          await this.entityService.deleteEntity(emailId, options.user_id);
          updateResult.entities_removed.push(emailId);
        }
      }
    }

    // Update email properties
    if (options.update_emails) {
      for (const emailUpdate of options.update_emails) {
        // Update the Email entity's address when it changed
        if (emailUpdate.address !== undefined) {
          await this.entityService.updateEntity({
            id: emailUpdate.id,
            data: { properties: { address: emailUpdate.address } },
            userId: options.user_id,
          });
        }
        await this.contactRelationService.updateContactRelationProperties(
          contactId,
          emailUpdate.id,
          'has_email',
          { is_primary: emailUpdate.is_primary, type: emailUpdate.type }
        );
        updateResult.entities_updated.push(emailUpdate.id);
      }
    }

    await this.opikService?.endSpan(emailSpan!);
  }

  /**
   * Stage 3: Add / remove / update phone entities and their `has_phone`
   * relations. Phone numbers are normalized to E.164 on update; orphans
   * are deleted.
   */
  private async processPhoneOperations(
    contactId: string,
    options: ContactUpdateOptions,
    traceId: string | undefined,
    updateResult: ContactUpdateResult
  ): Promise<void> {
    const phoneSpan = await this.opikService?.startSpan(
      traceId!,
      'phone_operations'
    );

    // Add new phones
    if (options.add_phones) {
      for (const phoneData of options.add_phones) {
        const phoneEntity = await this.contactRelationService.createPhoneEntity(
          phoneData,
          options.user_id
        );
        updateResult.entities_added.push(phoneEntity);

        const relation =
          await this.contactRelationService.createContactRelation(
            contactId,
            phoneEntity.id,
            'has_phone',
            {
              is_primary: phoneData.is_primary || false,
              type: phoneData.type || 'work',
            },
            options.user_id
          );
        updateResult.relations_added.push(relation);
      }
    }

    // Remove phones
    if (options.remove_phones) {
      for (const phoneId of options.remove_phones) {
        await this.contactRelationService.removeContactRelation(
          contactId,
          phoneId,
          'has_phone'
        );
        updateResult.relations_removed.push(phoneId);

        const isOrphaned =
          await this.contactRelationService.isEntityOrphaned(phoneId);
        if (isOrphaned) {
          await this.entityService.deleteEntity(phoneId, options.user_id);
          updateResult.entities_removed.push(phoneId);
        }
      }
    }

    // Update phone properties
    if (options.update_phones) {
      for (const phoneUpdate of options.update_phones) {
        await this.applyPhoneUpdate(contactId, phoneUpdate, options.user_id);
        updateResult.entities_updated.push(phoneUpdate.id);
      }
    }

    await this.opikService?.endSpan(phoneSpan!);
  }

  /**
   * Apply a single phone-update operation: re-normalize the number to
   * E.164 (refreshing country when the region changes) and update the
   * `has_phone` relation properties. Extracted from
   * `processPhoneOperations` to keep its cyclomatic complexity within
   * the project ESLint budget.
   */
  private async applyPhoneUpdate(
    contactId: string,
    phoneUpdate: NonNullable<ContactUpdateOptions['update_phones']>[number],
    userId?: string
  ): Promise<void> {
    if (phoneUpdate.number !== undefined) {
      const normalized = normalizePhoneToE164(phoneUpdate.number);
      const number = normalized?.e164 ?? phoneUpdate.number;
      const country = normalized?.country;
      await this.entityService.updateEntity({
        id: phoneUpdate.id,
        data: {
          properties: {
            number,
            country: country ?? undefined,
            country_code: country ?? undefined,
          },
        },
        userId,
      });
    }
    await this.contactRelationService.updateContactRelationProperties(
      contactId,
      phoneUpdate.id,
      'has_phone',
      { is_primary: phoneUpdate.is_primary, type: phoneUpdate.type }
    );
  }

  /**
   * Stage 4: Add / remove / update video account entities and their
   * `has_video_account` relations. Orphans are deleted.
   */
  private async processVideoAccountOperations(
    contactId: string,
    options: ContactUpdateOptions,
    traceId: string | undefined,
    updateResult: ContactUpdateResult
  ): Promise<void> {
    const videoSpan = await this.opikService?.startSpan(
      traceId!,
      'video_account_operations'
    );

    // Add new video accounts
    if (options.add_video_accounts) {
      for (const videoData of options.add_video_accounts) {
        const videoEntity =
          await this.contactRelationService.createVideoAccountEntity(
            videoData,
            options.user_id
          );
        updateResult.entities_added.push(videoEntity);

        const relation =
          await this.contactRelationService.createContactRelation(
            contactId,
            videoEntity.id,
            'has_video_account',
            {
              is_primary: videoData.is_primary || false,
              type: videoData.type || 'work',
            },
            options.user_id
          );
        updateResult.relations_added.push(relation);
      }
    }

    // Remove video accounts
    if (options.remove_video_accounts) {
      for (const videoId of options.remove_video_accounts) {
        await this.contactRelationService.removeContactRelation(
          contactId,
          videoId,
          'has_video_account'
        );
        updateResult.relations_removed.push(videoId);

        const isOrphaned =
          await this.contactRelationService.isEntityOrphaned(videoId);
        if (isOrphaned) {
          await this.entityService.deleteEntity(videoId, options.user_id);
          updateResult.entities_removed.push(videoId);
        }
      }
    }

    // Update video account properties
    if (options.update_video_accounts) {
      for (const videoUpdate of options.update_video_accounts) {
        // Update entity properties
        await this.entityService.updateEntity({
          id: videoUpdate.id,
          data: {
            properties: {
              personal_link: videoUpdate.personal_link,
              display_name: videoUpdate.display_name,
            },
          },
          userId: options.user_id,
        });

        // Update relation properties
        await this.contactRelationService.updateContactRelationProperties(
          contactId,
          videoUpdate.id,
          'has_video_account',
          { is_primary: videoUpdate.is_primary, type: videoUpdate.type }
        );
        updateResult.entities_updated.push(videoUpdate.id);
      }
    }

    await this.opikService?.endSpan(videoSpan!);
  }

  /**
   * Stage 5: Regenerate dedupe keys when emails, phones, or the LinkedIn URL
   * were modified. A changed `linkedin_url` must refresh `linkedin_url_key`,
   * otherwise a stale identity key survives the edit. Failures are logged and
   * surfaced via `updateResult.warnings` — they do NOT fail the overall update.
   */
  private async regenerateDedupeKeysIfNeeded(
    contactId: string,
    options: ContactUpdateOptions,
    traceId: string | undefined,
    updateResult: ContactUpdateResult
  ): Promise<void> {
    const linkedinUrlChanged = options.contact_data?.linkedin_url !== undefined;
    const dedupeKeyInputsChanged =
      options.add_emails?.length ||
      options.remove_emails?.length ||
      options.add_phones?.length ||
      options.remove_phones?.length ||
      linkedinUrlChanged;

    if (!this.dedupeKeyService || !dedupeKeyInputsChanged) {
      return;
    }

    const keyRegenSpan = await this.opikService?.startSpan(
      traceId!,
      'regenerate_dedupe_keys'
    );

    const keyRegenResult =
      await this.dedupeKeyService.regenerateKeys(contactId);

    if (!keyRegenResult.success) {
      // Log warning but don't fail the update
      logger.warn('Failed to regenerate dedupe keys for updated contact', {
        contactId,
        error: keyRegenResult.error,
      });
      updateResult.warnings.push('Failed to regenerate dedupe keys');
    }

    await this.opikService?.endSpan(keyRegenSpan!);
  }

  /**
   * Build the Opik trace metadata for an update call. Extracted to a
   * static helper so the orchestrator's cyclomatic complexity stays
   * within the project ESLint budget — each `?.length || 0` counts as a
   * branch, and 6 of them otherwise tip the orchestrator over the limit.
   */
  private static buildTraceMetadata(
    contactId: string,
    options: ContactUpdateOptions
  ): Record<string, unknown> {
    return {
      contactId,
      hasContactUpdates: !!options.contact_data,
      addEmailsCount: options.add_emails?.length || 0,
      removeEmailsCount: options.remove_emails?.length || 0,
      addPhonesCount: options.add_phones?.length || 0,
      removePhonesCount: options.remove_phones?.length || 0,
      addVideoAccountsCount: options.add_video_accounts?.length || 0,
      removeVideoAccountsCount: options.remove_video_accounts?.length || 0,
    };
  }
}
