// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for `AppSettingsService` — extracted from the monolithic
 * `SettingsService` in Phase 2.6a.
 *
 * `value`/`default_value` stay as `any` (Phase 3.1 deferral): tightening
 * them surfaces drift across every call site that stores a heterogeneous
 * setting payload. `entityService` and `transactionManager` likewise
 * remain `any` per the same deferral and to avoid alias indirection
 * banned by Sonar S6564.
 */

import type { Entity } from '../../EntityService.types';

export interface SettingOptions {
  key: string;
  value: any;
  category?: string;
  description?: string;
  user_id?: string;
  is_sensitive?: boolean;
  validation_schema?: Record<string, any>;
}

export interface SettingEntity extends Entity {
  properties: {
    key: string;
    value: any;
    category?: string;
    description?: string;
    user_id?: string;
    is_sensitive?: boolean;
    validation_schema?: Record<string, any>;
    default_value?: any;
    is_user_configurable?: boolean;
    requires_restart?: boolean;
    version?: string;
  };
}

/**
 * Narrow dependency slice for `AppSettingsService`.
 *
 * `entityService` and `transactionManager` stay as `any` here —
 * pre-existing Phase 3.1 deferral carried across from the monolithic
 * SettingsService. Per Sonar S6564, no `type X = any` alias indirection
 * is introduced.
 */
export interface AppSettingsServiceServices {
  entityService: any;
  transactionManager?: any;
}
