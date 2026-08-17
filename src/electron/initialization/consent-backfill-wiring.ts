// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.1 — startup wiring for the consent backfill.
 *
 * Deliberately SEPARATE from `consent-backfill.ts`: this file reaches into the
 * privacy handlers for the shared AuditLogService, which transitively loads
 * the keychain/secure-storage stack at import time. Keeping the backfill logic
 * itself free of that import lets integration tests exercise it over real
 * SQLite without dragging Electron's `app` into the module graph.
 */
import { logger } from '../../utils/logger';
import { ConsentService } from '../../services/kg/privacy/ConsentService';
import type { AuditLogService } from '../../services/kg/privacy/AuditLogService';
import { getSharedAuditLogService } from '../handlers/migrated/privacyHandlers';
import type { ConsentBackfillDependencies } from './consent-backfill';

/**
 * Assemble the dependencies from the initialized service bag.
 *
 * MUST be called after `registerHandlersWithFactory`: `getSharedAuditLogService`
 * throws until the privacy handlers register, and `createAuditEntry`
 * early-returns without it — so at the epic's originally stated hook point
 * (inside `initializeIntegrationServices`) a grandfathered grant could not be
 * audited at all. Returns `null` when the KG services are unavailable, so the
 * caller simply skips rather than crashing the bootstrap.
 */
export function buildConsentBackfillDeps(services: {
  db?: unknown;
  kgEntityService?: unknown;
  kgSettingsService?: unknown;
}): ConsentBackfillDependencies | null {
  if (
    !services.db ||
    !services.kgEntityService ||
    !services.kgSettingsService
  ) {
    logger.warn('Consent backfill skipped: KG services unavailable');
    return null;
  }

  let auditLogService: AuditLogService | undefined;
  try {
    auditLogService = getSharedAuditLogService()();
  } catch {
    // Handlers not registered yet — the grant still happens, but it would go
    // unaudited, so say so loudly rather than losing the trail silently.
    logger.warn(
      'Consent backfill has no AuditLogService — grandfathered grants will not be audited'
    );
  }

  return {
    entityService:
      services.kgEntityService as ConsentBackfillDependencies['entityService'],
    settingsService:
      services.kgSettingsService as ConsentBackfillDependencies['settingsService'],
    consentService: new ConsentService(
      services.db as never,
      services.kgEntityService as never,
      auditLogService
    ),
  };
}
