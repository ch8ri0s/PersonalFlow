// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.1 — startup wiring for the consent backfill.
 *
 * Deliberately SEPARATE from `consent-backfill.ts`: this file used to reach
 * into the privacy handlers for a shared AuditLogService. Host privacy
 * services are now injected on the Services bag from ElectronAdapter, so
 * backfill uses `services.consentService` directly (single authority).
 */
import { logger } from '../../utils/logger';
import type { ConsentService } from '../../services/kg/privacy/ConsentService';
import type { ConsentBackfillDependencies } from './consent-backfill';

/**
 * Assemble the dependencies from the initialized service bag.
 *
 * Prefer calling after handlers are registered so the rest of bootstrap has
 * completed, but AuditLogService is no longer required here — the injected
 * ConsentService already carries the host audit instance. Returns `null`
 * when KG/privacy services are unavailable so the caller skips rather than
 * crashing bootstrap.
 */
export function buildConsentBackfillDeps(services: {
  kgEntityService?: unknown;
  kgSettingsService?: unknown;
  consentService?: ConsentService | null;
}): ConsentBackfillDependencies | null {
  if (
    !services.kgEntityService ||
    !services.kgSettingsService ||
    !services.consentService
  ) {
    logger.warn('Consent backfill skipped: KG or consent services unavailable');
    return null;
  }

  return {
    entityService:
      services.kgEntityService as ConsentBackfillDependencies['entityService'],
    settingsService:
      services.kgSettingsService as ConsentBackfillDependencies['settingsService'],
    consentService: services.consentService,
  };
}
