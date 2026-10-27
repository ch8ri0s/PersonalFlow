// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge Field Selection IPC Handlers
 *
 * Handlers for N-way contact merging with explicit field selections:
 * - merge:get-candidates - Get candidates with field options
 * - merge:execute-with-selections - Execute merge with selections
 * - merge:preview-with-selections - Preview merge result
 * - merge:validate-selections - Validate field selections
 */

import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { MergeFieldSelectionHandlerServices } from './merge-field-selection-services.types';
import { logger } from '../../../utils/logger';
import { MergeFieldSelectionService } from '../../../services/kg/workflows/merge/MergeFieldSelectionService';
import {
  loadMethodTargetProperties,
  stampRelationDisplayValues,
  type MethodEntityLookup,
} from '../../../services/kg/workflows/merge/mergeRelationOptionValues';
import type { DuplicateGroupRepository } from '../../../repositories/DuplicateGroupRepository';
import type { GraphChangePort } from '../../../services/kg/graphChange';
import type { Entity } from '../../../types/kg';
import type { RelationOption, MergeCandidate } from '../../../types/merge';
import {
  GetMergeCandidatesRequestSchema,
  MergeWithFieldSelectionsRequestSchema,
  PreviewMergeRequestSchema,
  ValidateSelectionsRequestSchema,
  type GetMergeCandidatesRequest,
  type MergeWithFieldSelectionsRequest,
  type PreviewMergeRequest,
  type ValidateSelectionsRequest,
} from '../../../../specs/004-merge-field-selection/contracts/merge-field-selection.contract';

/**
 * Dependencies for merge field selection handlers
 */
export interface MergeFieldSelectionHandlerDependencies {
  duplicateGroupRepo: DuplicateGroupRepository;
  mergeFieldSelectionService: MergeFieldSelectionService;
}

/**
 * Relation data structure from relationship queries
 */
interface RelationData {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties: {
    value?: string;
    type?: string;
    is_primary?: boolean;
  };
  is_current: boolean;
}

/**
 * Convert entity and relations to MergeCandidate format
 */
function entityToMergeCandidate(
  entity: Entity,
  relations: RelationData[],
  isRepresentative: boolean
): MergeCandidate {
  const emails: RelationOption[] = [];
  const phones: RelationOption[] = [];
  const meeting_ids: RelationOption[] = [];

  for (const rel of relations) {
    if (rel.from_entity_id !== entity.id) continue;

    if (rel.relation_type === 'has_email') {
      emails.push({
        entity_id: rel.to_entity_id,
        value: rel.properties?.value || '',
        type: rel.properties?.type,
        source_contact_id: entity.id,
        is_primary: rel.properties?.is_primary ?? false,
      });
    } else if (rel.relation_type === 'has_phone') {
      phones.push({
        entity_id: rel.to_entity_id,
        value: rel.properties?.value || '',
        type: rel.properties?.type,
        source_contact_id: entity.id,
        is_primary: rel.properties?.is_primary ?? false,
      });
    } else if (rel.relation_type === 'has_meeting_id') {
      meeting_ids.push({
        entity_id: rel.to_entity_id,
        value: rel.properties?.value || '',
        type: rel.properties?.type,
        source_contact_id: entity.id,
        is_primary: rel.properties?.is_primary ?? false,
      });
    }
  }

  return {
    entity_id: entity.id,
    first_name: (entity.properties?.first_name as string) || '',
    last_name: (entity.properties?.last_name as string) || '',
    company_id: (entity.properties?.company_id as string) || null,
    company_name: (entity.properties?.company_name as string) || null,
    emails,
    phones,
    meeting_ids,
    is_representative: isRepresentative,
  };
}

async function stampMethodValuesOnRelations(
  relations: RelationData[],
  getEntity: MethodEntityLookup
): Promise<void> {
  const propertiesById = await loadMethodTargetProperties(relations, getEntity);
  stampRelationDisplayValues(relations, propertiesById);
}

/**
 * Mirror `merge:execute`: after an N-way merge the survivor is updated and
 * each duplicate is soft-deleted. Without this emit, UnifiedDataFacade keeps
 * the cached GET of the survivor (stale name/company) and live views keep
 * showing the absorbed contacts until a full reload.
 *
 * Emitted through GraphChangePort (AD-28) — do not add a direct
 * `broadcastKgChange` here; the ratchet forbids new call sites.
 */
function emitNWayMergeGraphChanges(
  port: GraphChangePort | null | undefined,
  mergedEntityId: string | undefined,
  duplicateEntityIds: string[]
): void {
  if (!port || !mergedEntityId) return;
  port.emit({
    entity_type: 'contact',
    operation: 'updated',
    entity_ids: [mergedEntityId],
  });
  if (duplicateEntityIds.length === 0) return;
  port.emit({
    entity_type: 'contact',
    operation: 'deleted',
    entity_ids: duplicateEntityIds,
  });
}

export function registerMergeFieldSelectionHandlers(
  factory: IPCHandlerFactory,
  services: MergeFieldSelectionHandlerServices,
  dependencies: MergeFieldSelectionHandlerDependencies
): void {
  const { duplicateGroupRepo, mergeFieldSelectionService } = dependencies;

  // 1. GET_CANDIDATES - Get merge candidates with field options
  factory.register({
    channel: 'merge:get-candidates',
    schema: GetMergeCandidatesRequestSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: GetMergeCandidatesRequest) => {
      logger.debug('Getting merge candidates', {
        duplicate_group_id: params.duplicate_group_id,
      });

      try {
        // 1. Get duplicate group
        const group = await duplicateGroupRepo.findById(
          params.duplicate_group_id
        );
        if (!group) {
          return {
            success: false,
            error: `Duplicate group ${params.duplicate_group_id} not found`,
          };
        }

        // 2. Get group members
        const members = await duplicateGroupRepo.getMembers(
          params.duplicate_group_id
        );
        if (!members || members.length === 0) {
          return {
            success: false,
            error: 'No members found in duplicate group',
          };
        }

        // 3. Fetch entities and their relations
        const entities: Entity[] = [];
        const allRelations: RelationData[] = [];
        let representativeEntityId: string | null = null;

        for (const member of members) {
          const entityResult = await services.kgEntityService?.getEntity(
            member.entity_id
          );
          if (entityResult?.success && entityResult.data) {
            entities.push(entityResult.data);

            if (member.is_representative) {
              representativeEntityId = member.entity_id;
            }

            // Get relations for this entity (outgoing only: has_email, has_phone)
            const relationsResult =
              await services.kgRelationshipService?.getEntityRelations(
                member.entity_id,
                { from_entity_id: member.entity_id }
              );
            if (relationsResult?.success && relationsResult.data) {
              allRelations.push(...(relationsResult.data as RelationData[]));
            }
          }
        }

        // Use first entity as representative if none marked
        if (!representativeEntityId && entities.length > 0) {
          representativeEntityId = entities[0].id;
        }

        await stampMethodValuesOnRelations(allRelations, async (id) => {
          if (!services.kgEntityService) return undefined;
          return services.kgEntityService.getEntity(id);
        });

        // 4. Build candidates array
        const candidates: MergeCandidate[] = entities.map((entity) =>
          entityToMergeCandidate(
            entity,
            allRelations,
            entity.id === representativeEntityId
          )
        );

        // 5. Generate field options using service
        const fieldOptions = mergeFieldSelectionService.generateAllOptions(
          entities,
          allRelations as any
        );

        // 6. Generate auto-selections
        const autoSelections =
          mergeFieldSelectionService.generateAutoSelections(fieldOptions);

        logger.debug('Merge candidates retrieved', {
          candidate_count: candidates.length,
          representative_entity_id: representativeEntityId,
        });

        return {
          success: true,
          data: {
            candidates,
            representative_entity_id: representativeEntityId!,
            first_name_options: fieldOptions.first_name_options,
            last_name_options: fieldOptions.last_name_options,
            company_options: fieldOptions.company_options,
            email_options: fieldOptions.email_options,
            phone_options: fieldOptions.phone_options,
            meeting_options: fieldOptions.meeting_options,
            auto_selections: autoSelections,
          },
        };
      } catch (error) {
        logger.error('Error getting merge candidates:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'Failed to get merge candidates',
        };
      }
    },
  });

  // 2. EXECUTE_WITH_SELECTIONS - Execute merge with explicit field selections
  factory.register({
    channel: 'merge:execute-with-selections',
    schema: MergeWithFieldSelectionsRequestSchema,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (
      params: MergeWithFieldSelectionsRequest,
      _event,
      context
    ) => {
      logger.debug('Executing merge with selections', {
        duplicate_group_id: params.duplicate_group_id,
        representative_entity_id: params.representative_entity_id,
        duplicate_count: params.duplicate_entity_ids.length,
        user_id: context.userId,
      });

      if (!services.duplicatesFacade) {
        logger.error(
          'DuplicatesFacade not initialized (merge namespace required)'
        );
        return {
          success: false,
          error: 'Entity merge service not available',
        };
      }

      try {
        const result =
          await services.duplicatesFacade?.merge.mergeWithFieldSelections(
            params
          );

        if (!result.success) {
          return {
            success: false,
            error: result.error,
          };
        }

        logger.debug('Merge executed successfully', {
          merged_entity_id: result.data?.merged_entity_id,
          merge_history_id: result.data?.merge_history_id,
        });

        emitNWayMergeGraphChanges(
          services.graphChangePort,
          result.data?.merged_entity_id,
          params.duplicate_entity_ids
        );

        return {
          success: true,
          data: {
            merged_entity_id: result.data?.merged_entity_id,
            merge_history_id: result.data?.merge_history_id,
            deleted_entity_count: result.data?.deleted_entity_count,
            deleted_relation_count: result.data?.deleted_relation_count,
          },
        };
      } catch (error) {
        logger.error('Error executing merge with selections:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to execute merge',
        };
      }
    },
  });

  // 3. PREVIEW_WITH_SELECTIONS - Preview merge result
  factory.register({
    channel: 'merge:preview-with-selections',
    schema: PreviewMergeRequestSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: PreviewMergeRequest) => {
      logger.debug('Previewing merge with selections', {
        duplicate_group_id: params.duplicate_group_id,
      });

      try {
        // Validate selections first
        const validationResult = mergeFieldSelectionService.validateSelections(
          params.field_selections
        );

        if (!validationResult.is_valid) {
          return {
            success: true,
            validation_errors: validationResult.errors,
          };
        }

        // Get duplicate group to fetch options for preview building
        const group = await duplicateGroupRepo.findById(
          params.duplicate_group_id
        );
        if (!group) {
          return {
            success: false,
            error: `Duplicate group ${params.duplicate_group_id} not found`,
          };
        }

        // Get members and their entities/relations
        const members = await duplicateGroupRepo.getMembers(
          params.duplicate_group_id
        );
        const entities: Entity[] = [];
        const allRelations: RelationData[] = [];

        for (const member of members) {
          const entityResult = await services.kgEntityService?.getEntity(
            member.entity_id
          );
          if (entityResult?.success && entityResult.data) {
            entities.push(entityResult.data);

            const relationsResult =
              await services.kgRelationshipService?.getEntityRelations(
                member.entity_id,
                { from_entity_id: member.entity_id }
              );
            if (relationsResult?.success && relationsResult.data) {
              allRelations.push(...(relationsResult.data as RelationData[]));
            }
          }
        }

        await stampMethodValuesOnRelations(allRelations, async (id) => {
          if (!services.kgEntityService) return undefined;
          return services.kgEntityService.getEntity(id);
        });

        // Generate field options for preview building
        const fieldOptions = mergeFieldSelectionService.generateAllOptions(
          entities,
          allRelations as any
        );

        // Build preview
        const preview = mergeFieldSelectionService.buildPreview(
          params.field_selections,
          fieldOptions
        );

        return {
          success: true,
          data: preview,
        };
      } catch (error) {
        logger.error('Error previewing merge:', error as Error);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Failed to preview merge',
        };
      }
    },
  });

  // 4. VALIDATE_SELECTIONS - Validate field selections
  factory.register({
    channel: 'merge:validate-selections',
    schema: ValidateSelectionsRequestSchema,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params: ValidateSelectionsRequest) => {
      logger.debug('Validating merge selections');

      try {
        const validationResult = mergeFieldSelectionService.validateSelections(
          params.field_selections
        );

        return {
          success: true,
          data: {
            is_valid: validationResult.is_valid,
            errors: validationResult.errors,
          },
        };
      } catch (error) {
        logger.error('Error validating selections:', error as Error);
        return {
          success: false,
          is_valid: false,
          errors: [
            {
              field: 'first_name' as const,
              message:
                error instanceof Error ? error.message : 'Validation failed',
            },
          ],
        };
      }
    },
  });

  logger.info('Merge field selection handlers registered successfully');
}
