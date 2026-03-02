// SPDX-License-Identifier: EUPL-1.2
// Specialized services
export { EntityCreateService } from './EntityCreateService';
export type {
  DuplicateCheckCreateResult,
  EntityCreateOptions,
  DuplicateCheckOptions,
} from './EntityCreateService';

export { EntityReadService } from './EntityReadService';

export { EntityUpdateService } from './EntityUpdateService';
export type { EntityUpdateOptions } from './EntityUpdateService';

export { EntityLifecycleService } from './EntityLifecycleService';
export type { EntityLifecycleOptions } from './EntityLifecycleService';

// Facade (backward compatible)
export { EntityCRUDFacade, EntityCRUDService } from './EntityCRUDFacade';
