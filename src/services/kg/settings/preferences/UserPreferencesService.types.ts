// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for `UserPreferencesService` — extracted from the
 * monolithic `SettingsService` in Phase 2.6a.
 *
 * `entityService` stays as `any` here per Phase 3.1 deferral; per Sonar
 * S6564, no `type X = any` alias indirection is introduced.
 */

import type { Entity } from '../../EntityService.types';

export interface PreferenceOptions {
  category: string;
  preferences: Record<string, any>;
  user_id?: string;
  description?: string;
}

export interface PreferenceEntity extends Entity {
  properties: {
    user_id: string;
    category: string;
    preferences: Record<string, any>;
    description?: string;
    last_modified?: Date;
    sync_across_devices?: boolean;
  };
}

/**
 * Narrow dependency slice for `UserPreferencesService`.
 */
export interface UserPreferencesServiceServices {
  entityService: any;
}
