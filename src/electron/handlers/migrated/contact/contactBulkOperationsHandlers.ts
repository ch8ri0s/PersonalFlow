// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Bulk Operations IPC Handlers
 * Handles bulk delete, bulk tag, and bulk export operations for contacts
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import type { ContactBulkOperationsHandlerServices } from './contact-bulk-operations-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import { sanitizeTagList } from '../../../../services/kg/utils/tagUtils';
import { TagNormalizationService } from '../../../../services/kg/workflows/TagNormalizationService';
import { isContact } from '../../../../services/kg/entityType';
import { broadcastKgChange } from '../../utils/kgChangeBroadcast';

/**
 * Concurrency limit for parallel batch operations
 */
const BATCH_CONCURRENCY = 10;

/**
 * Bulk delete request params
 */
interface BulkDeleteParams {
  contact_ids: string[];
}

/**
 * Bulk update tags request params
 */
interface BulkUpdateTagsParams {
  contact_ids: string[];
  tags: string[];
  operation: 'add' | 'remove' | 'set';
}

/**
 * Bulk export request params
 */
interface BulkExportParams {
  contact_ids: string[];
  format?: 'csv' | 'json' | 'vcard';
}

/**
 * Bulk restore request params
 * Each snapshot must include the deleted_at timestamp captured during deletion
 * so that restoreEntity can match the soft-delete transaction exactly.
 * snake_case at the IPC boundary — the renderer client transforms its
 * camelCase `deletedAt` to `deleted_at` before invoke.
 */
interface BulkRestoreParams {
  snapshots: Array<{ id: string; deleted_at: string }>;
}

/**
 * Register all contact bulk operation handlers
 */
export function registerContactBulkOperationsHandlers(
  factory: IPCHandlerFactory,
  services: ContactBulkOperationsHandlerServices
): void {
  // ===== BULK DELETE CONTACTS =====
  factory.register({
    channel: 'contact:bulkDelete',
    schema: schemas.workflow.bulkDelete,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (params: BulkDeleteParams) => {
      logger.info('Bulk delete contacts', {
        count: params.contact_ids.length,
      });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
        };
      }

      const results: Array<{ id: string; success: boolean; error?: string }> =
        [];
      // snake_case at the IPC boundary — round-trips through the renderer
      // client (camelCase `deletedAt` in the renderer) back into
      // contact:bulkRestore, whose schema expects `deleted_at`.
      const snapshots: Array<{ id: string; deleted_at: string }> = [];

      // Perform deletions in parallel batches and capture deletedAt from result
      const deleteContact = async (contactId: string) => {
        try {
          const deleteResult =
            await services.kgEntityService!.deleteEntity(contactId);
          if (deleteResult.success && deleteResult.data?.deletedAt) {
            snapshots.push({
              id: contactId,
              deleted_at: deleteResult.data.deletedAt,
            });
          }
          return {
            id: contactId,
            success: deleteResult.success,
            error: deleteResult.error,
          };
        } catch (error) {
          const errorMessage =
            error instanceof Error ? error.message : 'Unknown error';
          return {
            id: contactId,
            success: false,
            error: errorMessage,
          };
        }
      };

      // Process in parallel batches with concurrency limit
      for (let i = 0; i < params.contact_ids.length; i += BATCH_CONCURRENCY) {
        const batch = params.contact_ids.slice(i, i + BATCH_CONCURRENCY);
        const batchResults = await Promise.all(batch.map(deleteContact));
        results.push(...batchResults);
      }

      const successCount = results.filter((r) => r.success).length;
      const failedCount = results.filter((r) => !r.success).length;

      // System-wide kg:change emit — mirrors the single kg:entity:delete
      // handler. Without it the renderer's UnifiedData cache is never
      // invalidated and the contacts list keeps showing the deleted rows
      // until a manual reload. One event per deleted contact; the
      // renderer's subscription manager debounces the burst into a single
      // refetch.
      for (const r of results) {
        if (r.success) {
          broadcastKgChange({
            entityType: 'contact',
            operation: 'deleted',
            entityId: r.id,
          });
        }
      }

      logger.info('Bulk delete completed', {
        total: params.contact_ids.length,
        successful: successCount,
        failed: failedCount,
      });

      return {
        success: failedCount === 0,
        data: {
          total: params.contact_ids.length,
          successful: successCount,
          failed: failedCount,
          results,
          // Include snapshots for undo support
          snapshots: snapshots.length > 0 ? snapshots : undefined,
        },
      };
    },
  });

  // ===== BULK UPDATE TAGS =====
  factory.register({
    channel: 'contact:bulkUpdateTags',
    schema: schemas.workflow.bulkUpdateTags,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async (params: BulkUpdateTagsParams) => {
      logger.info('Bulk update tags', {
        count: params.contact_ids.length,
        operation: params.operation,
        tags: params.tags,
      });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
        };
      }

      // Sanitize input tags
      const sanitizedInputTags = sanitizeTagList(params.tags);

      // Helper to update a single contact's tags
      const updateContactTags = async (
        contactId: string
      ): Promise<{ id: string; success: boolean; error?: string }> => {
        try {
          // Get current contact
          const entityResult =
            await services.kgEntityService!.getEntity(contactId);
          if (!entityResult.success || !entityResult.data) {
            return {
              id: contactId,
              success: false,
              error: 'Contact not found',
            };
          }

          const contact = entityResult.data;
          if (!isContact(contact)) {
            return {
              id: contactId,
              success: false,
              error: 'Entity is not a Contact',
            };
          }

          // Get current tags
          const currentTags: string[] = contact.properties?.tags || [];

          // Apply operation
          let newTags: string[];
          switch (params.operation) {
            case 'set':
              newTags = sanitizedInputTags;
              break;
            case 'add':
              newTags = sanitizeTagList([
                ...currentTags,
                ...sanitizedInputTags,
              ]);
              break;
            case 'remove': {
              const tagsToRemove = new Set(
                sanitizedInputTags.map((t) => t.toLowerCase())
              );
              const sanitizedCurrentTags = sanitizeTagList(currentTags);
              newTags = sanitizedCurrentTags.filter(
                (t) => !tagsToRemove.has(t.toLowerCase())
              );
              break;
            }
          }

          // Update properties.tags on entity (backward compatibility)
          const updateResult = await services.kgEntityService!.updateEntity(
            contactId,
            { tags: newTags }
          );

          if (!updateResult.success) {
            return {
              id: contactId,
              success: false,
              error: updateResult.error,
            };
          }

          // Dual-write: sync tagged_with relations
          if (services.kgRelationshipService && services.db) {
            try {
              const tagNormService = new TagNormalizationService(
                services.db,
                services.kgEntityService!,
                services.kgRelationshipService
              );
              await tagNormService.normalizeEntityTags(contactId);
            } catch (error) {
              logger.warn('Failed to sync tagged_with relations in bulk op', {
                contactId,
                error: (error as Error).message,
              });
            }
          }

          return {
            id: contactId,
            success: true,
          };
        } catch (error) {
          const errorMessage =
            error instanceof Error ? error.message : 'Unknown error';
          return {
            id: contactId,
            success: false,
            error: errorMessage,
          };
        }
      };

      // Process in parallel batches with concurrency limit
      const results: Array<{ id: string; success: boolean; error?: string }> =
        [];
      for (let i = 0; i < params.contact_ids.length; i += BATCH_CONCURRENCY) {
        const batch = params.contact_ids.slice(i, i + BATCH_CONCURRENCY);
        const batchResults = await Promise.all(batch.map(updateContactTags));
        results.push(...batchResults);
      }

      const successCount = results.filter((r) => r.success).length;
      const failedCount = results.filter((r) => !r.success).length;

      // Live list views refresh via kg:change — mirrors the bulkDelete
      // broadcast above. One event per updated contact; the renderer's
      // subscription manager debounces the burst into a single refetch.
      // Without this, the contacts list keeps rendering the pre-update
      // tags until a manual reload.
      for (const r of results) {
        if (r.success) {
          broadcastKgChange({
            entityType: 'contact',
            operation: 'updated',
            entityId: r.id,
          });
        }
      }

      logger.info('Bulk update tags completed', {
        total: params.contact_ids.length,
        successful: successCount,
        failed: failedCount,
      });

      return {
        success: failedCount === 0,
        data: {
          total: params.contact_ids.length,
          successful: successCount,
          failed: failedCount,
          results,
        },
      };
    },
  });

  // ===== BULK EXPORT CONTACTS =====
  factory.register({
    channel: 'contact:bulkExport',
    schema: schemas.workflow.bulkExport,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (params: BulkExportParams) => {
      logger.info('Bulk export contacts', {
        count: params.contact_ids.length,
        format: params.format || 'csv',
      });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
        };
      }

      // Helper to fetch a single contact
      const fetchContact = async (contactId: string): Promise<any | null> => {
        try {
          const entityResult =
            await services.kgEntityService!.getEntity(contactId);
          if (entityResult.success && entityResult.data) {
            return entityResult.data;
          }
          return null;
        } catch (error) {
          logger.warn('Failed to fetch contact for export', {
            contactId,
            error,
          });
          return null;
        }
      };

      // Fetch contacts in parallel batches
      const contacts: any[] = [];
      for (let i = 0; i < params.contact_ids.length; i += BATCH_CONCURRENCY) {
        const batch = params.contact_ids.slice(i, i + BATCH_CONCURRENCY);
        const batchResults = await Promise.all(batch.map(fetchContact));
        contacts.push(...batchResults.filter(Boolean));
      }

      const format = params.format || 'csv';
      let exportData: any;

      if (format === 'csv') {
        // Enhanced CSV export with more fields
        const headers = [
          'id',
          'first_name',
          'last_name',
          'email',
          'phone',
          'company',
          'job_title',
          'bio',
          'linkedin_url',
          'location',
          'website',
          'tags',
          'created_at',
          'updated_at',
        ];
        const rows = contacts.map((contact: any) => {
          const props = contact.properties || {};
          return [
            contact.id,
            props.first_name || '',
            props.last_name || '',
            props.email || '',
            props.phone || '',
            props.company || '',
            props.job_title || '',
            props.bio || '',
            props.linkedin_url || '',
            props.location || '',
            props.website || '',
            (props.tags || []).join(';'),
            contact.created_at || '',
            contact.updated_at || '',
          ];
        });

        exportData = {
          headers,
          rows,
          format: 'csv',
        };
      } else if (format === 'vcard') {
        // Generate vCard 3.0 format with UID and enhanced fields
        const vcards = contacts.map((contact: any) => {
          const props = contact.properties || {};
          const firstName = props.first_name || '';
          const lastName = props.last_name || '';
          const email = props.email || '';
          const phone = props.phone || '';
          const company = props.company || '';
          const jobTitle = props.job_title || '';
          const bio = props.bio || '';
          const website = props.website || '';
          const linkedinUrl = props.linkedin_url || '';
          const location = props.location || '';

          return [
            'BEGIN:VCARD',
            'VERSION:3.0',
            `UID:${contact.id}`,
            `N:${lastName};${firstName};;;`,
            `FN:${firstName} ${lastName}`.trim(),
            email ? `EMAIL;TYPE=INTERNET:${email}` : '',
            phone ? `TEL;TYPE=CELL:${phone}` : '',
            company ? `ORG:${company}` : '',
            jobTitle ? `TITLE:${jobTitle}` : '',
            bio ? `NOTE:${bio.replaceAll('\n', String.raw`\n`)}` : '',
            website ? `URL:${website}` : '',
            linkedinUrl ? `X-SOCIALPROFILE;TYPE=linkedin:${linkedinUrl}` : '',
            location ? `ADR;TYPE=WORK:;;${location};;;;` : '',
            `REV:${contact.updated_at || new Date().toISOString()}`,
            'END:VCARD',
          ]
            .filter(Boolean)
            .join('\n');
        });

        exportData = {
          content: vcards.join('\n\n'),
          format: 'vcard',
        };
      } else {
        // JSON format
        exportData = {
          contacts,
          total: contacts.length,
          format: 'json',
        };
      }

      return {
        success: true,
        data: {
          ...exportData,
          exportedCount: contacts.length,
          requestedCount: params.contact_ids.length,
        },
      };
    },
  });

  // ===== BULK RESTORE CONTACTS =====
  factory.register({
    channel: 'contact:bulkRestore',
    schema: schemas.workflow.bulkRestore,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (params: BulkRestoreParams) => {
      logger.info('Bulk restore contacts', {
        count: params.snapshots.length,
      });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
        };
      }

      const results: Array<{ id: string; success: boolean; error?: string }> =
        [];

      // Restore soft-deleted entities using their recorded deletion timestamp.
      // restoreEntity matches on (id, deleted_at) to un-set deleted_at/valid_to
      // and restores all relations soft-deleted at the same timestamp.
      for (const snapshot of params.snapshots) {
        try {
          const restoreResult = await services.kgEntityService.restoreEntity(
            snapshot.id,
            snapshot.deleted_at
          );

          if (restoreResult.success) {
            // Restored rows must reappear in live list views without a
            // reload — same kg:change contract as the delete broadcast.
            broadcastKgChange({
              entityType: 'contact',
              operation: 'created',
              entityId: snapshot.id,
            });
          }

          results.push({
            id: snapshot.id,
            success: restoreResult.success,
            error: restoreResult.error,
          });
        } catch (error) {
          const errorMessage =
            error instanceof Error ? error.message : 'Unknown error';
          results.push({
            id: snapshot.id,
            success: false,
            error: errorMessage,
          });
        }
      }

      const successCount = results.filter((r) => r.success).length;
      const failedCount = results.filter((r) => !r.success).length;

      logger.info('Bulk restore completed', {
        total: params.snapshots.length,
        successful: successCount,
        failed: failedCount,
      });

      return {
        success: failedCount === 0,
        data: {
          total: params.snapshots.length,
          successful: successCount,
          failed: failedCount,
          results,
        },
      };
    },
  });

  logger.info('✅ Contact bulk operations handlers registered');
}
