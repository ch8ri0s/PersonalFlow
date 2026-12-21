// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the relationship-strength IPC handlers
 * (Story 11.2). Handlers stay thin and depend only on this.
 */
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { RelationshipScoreRow } from '../../../repositories/RelationshipScoreRepository.types';

export interface StrengthHandlerServices {
  relationshipScoreService?: {
    get(contactId: string): ServiceResult<RelationshipScoreRow | null>;
    recompute(contactId: string): ServiceResult<RelationshipScoreRow>;
    list(contactIds?: readonly string[]): ServiceResult<RelationshipScoreRow[]>;
  };
}
