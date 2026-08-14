// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the inferred-connection IPC handlers.
 *
 * Follows the per-handler narrow-interface pattern (see relation-services.types.ts):
 * lists only the single dependency these handlers consume, so missing-field bugs
 * are caught at compile time. Field name matches `Services` exactly so the
 * registerHandlers.ts wiring needs no special casing.
 */

import type { IRelationshipInferenceService } from '../../../services/kg/relationship/RelationshipInferenceService.types';

export interface RelationInferenceHandlerServices {
  /** Co-attendance inference engine: infer / promote / dismiss. */
  kgRelationshipInferenceService: IRelationshipInferenceService | null;
}
