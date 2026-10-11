// SPDX-License-Identifier: EUPL-1.2
/**
 * Base service interface shared across all service definitions.
 */
import type { ServiceResult } from '../../utils/ServiceResultBuilder';

// Base service interface
export interface BaseService {
  initialize(): Promise<ServiceResult<void> | boolean | void>;
  shutdown(): Promise<ServiceResult<void> | void>;
}
