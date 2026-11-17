// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the `kg:sensitivity:*` IPC handlers
 * (Story 72.1). Handlers stay thin and depend only on this.
 */
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  EntitySensitivity,
  SetSensitiveInput,
  SetSensitiveResult,
} from '../../../services/kg/privacy/EntitySensitivityService';

export interface SensitivityHandlerServices {
  entitySensitivityService?: {
    getSensitivity(entityId: string): Promise<ServiceResult<EntitySensitivity>>;
    setSensitive(
      input: SetSensitiveInput
    ): Promise<ServiceResult<SetSensitiveResult>>;
    getSensitiveIds(
      entityIds: readonly string[]
    ): Promise<ServiceResult<string[]>>;
  } | null;
}
