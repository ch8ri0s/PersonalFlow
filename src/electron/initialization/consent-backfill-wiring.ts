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
import {
  reportConsentBackfillUnavailable,
  scheduleConsentBackfill,
  type ConsentBackfillDependencies,
} from './consent-backfill';

/** The slice of the initialized service bag the backfill is built from. */
export interface ConsentBackfillServices {
  kgEntityService?: unknown;
  kgSettingsService?: unknown;
  consentService?: ConsentService | null;
}

const REQUIRED_SERVICES = [
  'kgEntityService',
  'kgSettingsService',
  'consentService',
] as const;

function missingServices(services: ConsentBackfillServices): string[] {
  return REQUIRED_SERVICES.filter((name) => !services[name]);
}

/**
 * Assemble the dependencies from the initialized service bag.
 *
 * Prefer calling after handlers are registered so the rest of bootstrap has
 * completed, but AuditLogService is no longer required here — the injected
 * ConsentService already carries the host audit instance. Returns `null`
 * when KG/privacy services are unavailable; {@link startConsentBackfill}
 * then reports it (a failed run unless the store is already sealed) instead
 * of crashing bootstrap.
 */
export function buildConsentBackfillDeps(
  services: ConsentBackfillServices
): ConsentBackfillDependencies | null {
  const missing = missingServices(services);
  if (missing.length > 0) {
    logger.warn(
      `Consent backfill cannot run: missing ${missing.join(', ')}; reporting it`
    );
    return null;
  }

  return {
    entityService:
      services.kgEntityService as ConsentBackfillDependencies['entityService'],
    settingsService:
      services.kgSettingsService as ConsentBackfillDependencies['settingsService'],
    consentService:
      services.consentService as ConsentBackfillDependencies['consentService'],
  };
}

/**
 * Startup entry point. Schedules the backfill when its dependencies assemble;
 * otherwise reports the skip as a failed run unless the store is already
 * sealed (Epic 62 retro item 22), so the persisted failure counter moves and
 * Diagnostics learns the backfill cannot run. Fire-and-forget either way:
 * never throws or rejects into bootstrap.
 */
export function startConsentBackfill(services: ConsentBackfillServices): void {
  const deps = buildConsentBackfillDeps(services);
  if (deps) {
    scheduleConsentBackfill(deps);
    return;
  }

  const settingsService = (services.kgSettingsService ?? null) as
    | ConsentBackfillDependencies['settingsService']
    | null;
  void reportConsentBackfillUnavailable(
    missingServices(services),
    settingsService
  ).catch((error) => {
    logger.warn('Consent backfill skip could not be reported', {
      error: error instanceof Error ? error.message : String(error),
    });
  });
}
