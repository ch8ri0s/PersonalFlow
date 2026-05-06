// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for `GdprConsentService` — extracted from the monolithic
 * `SettingsService` in Phase 2.6a.
 *
 * `entityService` stays as `any` here per Phase 3.1 deferral; per Sonar
 * S6564, no `type X = any` alias indirection is introduced.
 */

import type { Entity } from '../../EntityService.types';

export interface ConsentOptions {
  consent_type: string;
  granted: boolean;
  purpose: string;
  user_id?: string;
  expires_at?: Date;
  metadata?: Record<string, any>;
}

export interface ConsentEntity extends Entity {
  properties: {
    user_id?: string;
    consent_type: string;
    granted: boolean;
    purpose: string;
    granted_at?: Date;
    revoked_at?: Date;
    expires_at?: Date;
    metadata?: Record<string, any>;
    legal_basis?: string;
    data_retention_period?: number;
  };
}

/**
 * Narrow dependency slice for `GdprConsentService`.
 */
export interface GdprConsentServiceServices {
  entityService: any;
}
