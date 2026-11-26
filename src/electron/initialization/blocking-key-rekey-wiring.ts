// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-299 — startup wiring for the one-shot blocking-key re-key.
 *
 * Builds the stored-state blocking-key service from its factory (the same
 * one every other production key writer uses) over the live database handle
 * of the initialized service bag. Separate from `blocking-key-rekey.ts` so
 * the job itself stays testable with plain fakes.
 */
import { logger } from '../../utils/logger';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { createStoredStateBlockingKeyService } from '../../services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import {
  reportBlockingKeyRekeyUnavailable,
  scheduleBlockingKeyRekey,
  type BlockingKeyRekeyDependencies,
} from './blocking-key-rekey';

/** The slice of the initialized service bag the job is built from. */
export interface BlockingKeyRekeyServices {
  db?: unknown;
  kgSettingsService?: unknown;
}

const REQUIRED_SERVICES = ['db', 'kgSettingsService'] as const;

function missingServices(services: BlockingKeyRekeyServices): string[] {
  return REQUIRED_SERVICES.filter((name) => !services[name]);
}

/**
 * Startup entry point: schedules the re-key when its dependencies assemble,
 * otherwise reports the skip (a failed run unless already sealed).
 * Fire-and-forget either way: never throws or rejects into bootstrap.
 */
export function startBlockingKeyRekey(
  services: BlockingKeyRekeyServices
): void {
  const settingsService = (services.kgSettingsService ?? null) as
    BlockingKeyRekeyDependencies['settingsService'] | null;
  const missing = missingServices(services);
  if (missing.length === 0 && settingsService) {
    try {
      scheduleBlockingKeyRekey({
        blockingKeyService: createStoredStateBlockingKeyService(
          services.db as IDatabaseAccess
        ),
        settingsService,
      });
      return;
    } catch (error) {
      logger.warn('Blocking-key re-key could not be scheduled', {
        error: error instanceof Error ? error.message : String(error),
      });
      return;
    }
  }

  logger.warn(
    `Blocking-key re-key cannot run: missing ${missing.join(', ')}; reporting it`
  );
  void reportBlockingKeyRekeyUnavailable(missing, settingsService).catch(
    (error: unknown) => {
      logger.warn('Blocking-key re-key skip could not be reported', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  );
}
