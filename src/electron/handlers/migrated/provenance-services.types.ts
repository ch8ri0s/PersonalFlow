// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Provenance IPC handler factory functions.
 * Field-level provenance tracking — Epic 39, Story 39.2.
 */
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { FieldProvenanceRow } from '../../../types/merge-source';

export interface ProvenanceHandlerServices {
  kgProvenanceService?: {
    getByEntity(entityId: string): Promise<ServiceResult<FieldProvenanceRow[]>>;
  };
}
