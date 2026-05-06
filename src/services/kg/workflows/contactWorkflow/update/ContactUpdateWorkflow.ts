// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable complexity, sonarjs/cognitive-complexity, max-lines-per-function -- updateContact orchestrates email/phone/video add/remove/update + dedupe key regeneration; named-stage decomposition is queued for Phase 2.4b */
/**
 * Contact update sub-service.
 *
 * Owns `updateContact` (atomic update of contact properties + email/phone/
 * video-account add/remove/update operations + dedupe-key regeneration)
 * extracted from the monolithic `ContactWorkflowService` in Phase 2.4a.
 * Behaviour, logging, span/trace names, and error semantics are preserved
 * verbatim — this is a structural move only.
 */

import type { ServiceResult } from '../../../../../types/services';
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

// `contactRelationService` stays as `any` until Phase 3.1 narrows it to
// the facade type — alias indirection removed per Sonar S6564.

export class ContactUpdateWorkflow {
  private readonly entityService: EntityService;
  private readonly transactionManager: TransactionManager;
  private readonly contactRelationService: any;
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
      {
        contactId,
        hasContactUpdates: !!options.contact_data,
        addEmailsCount: options.add_emails?.length || 0,
        removeEmailsCount: options.remove_emails?.length || 0,
        addPhonesCount: options.add_phones?.length || 0,
        removePhonesCount: options.remove_phones?.length || 0,
        addVideoAccountsCount: options.add_video_accounts?.length || 0,
        removeVideoAccountsCount: options.remove_video_accounts?.length || 0,
      }
    );

    try {
      // Use TransactionManager for atomic updates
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

          // 1. Update contact entity properties if provided
          if (options.contact_data) {
            const updateSpan = await this.opikService?.startSpan(
              traceId!,
              'update_contact_entity'
            );

            const contactUpdate = await this.entityService.updateEntity({
              id: contactId,
              data: { properties: options.contact_data },
              userId: options.user_id,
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
          } else {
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

          // 2. Handle email operations
          const emailSpan = await this.opikService?.startSpan(
            traceId!,
            'email_operations'
          );

          // Add new emails
          if (options.add_emails) {
            for (const emailData of options.add_emails) {
              const emailEntity =
                await this.contactRelationService.createEmailEntity(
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

          // 3. Handle phone operations
          const phoneSpan = await this.opikService?.startSpan(
            traceId!,
            'phone_operations'
          );

          // Add new phones
          if (options.add_phones) {
            for (const phoneData of options.add_phones) {
              const phoneEntity =
                await this.contactRelationService.createPhoneEntity(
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
              // Update the Phone entity's number (normalized to E.164)
              // when it changed. Also refresh country when the new number
              // parses to a different region.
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
                  userId: options.user_id,
                });
              }
              await this.contactRelationService.updateContactRelationProperties(
                contactId,
                phoneUpdate.id,
                'has_phone',
                { is_primary: phoneUpdate.is_primary, type: phoneUpdate.type }
              );
              updateResult.entities_updated.push(phoneUpdate.id);
            }
          }

          await this.opikService?.endSpan(phoneSpan!);

          // 4. Handle video account operations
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

          // 5. Regenerate dedupe keys if emails or phones were modified
          const emailsOrPhonesChanged =
            options.add_emails?.length ||
            options.remove_emails?.length ||
            options.add_phones?.length ||
            options.remove_phones?.length;

          if (this.dedupeKeyService && emailsOrPhonesChanged) {
            const keyRegenSpan = await this.opikService?.startSpan(
              traceId!,
              'regenerate_dedupe_keys'
            );

            const keyRegenResult =
              await this.dedupeKeyService.regenerateKeys(contactId);

            if (!keyRegenResult.success) {
              // Log warning but don't fail the update
              logger.warn(
                'Failed to regenerate dedupe keys for updated contact',
                {
                  contactId,
                  error: keyRegenResult.error,
                }
              );
              updateResult.warnings.push('Failed to regenerate dedupe keys');
            }

            await this.opikService?.endSpan(keyRegenSpan!);
          }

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
}
