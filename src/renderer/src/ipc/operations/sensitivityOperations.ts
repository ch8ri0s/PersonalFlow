// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Sensitivity IPC Operations (Story 72.1)
 *
 * Types for `kg:sensitivity:*` channels handled by
 * `src/electron/handlers/migrated/sensitivityHandlers.ts`. The flag keeps a
 * contact or company private from every AI assistant (AD-22).
 *
 * Channel pattern: kg:sensitivity:${methodName}
 */

import type { ServiceResult } from '../createIPCClient';

export interface EntitySensitivity {
  entityId: string;
  sensitive: boolean;
}

export interface SetSensitivityResult extends EntitySensitivity {
  /** False when the entity already had the requested value. */
  changed: boolean;
}

export interface SensitivityOperations {
  get: (params: {
    entityId: string;
  }) => Promise<ServiceResult<EntitySensitivity>>;
  set: (params: {
    entityId: string;
    sensitive: boolean;
  }) => Promise<ServiceResult<SetSensitivityResult>>;
  /** The Sensitive subset of `entityIds` (at most 500 per call). */
  getMany: (params: {
    entityIds: string[];
  }) => Promise<ServiceResult<string[]>>;
}
