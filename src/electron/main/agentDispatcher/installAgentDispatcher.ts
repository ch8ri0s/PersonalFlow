// SPDX-License-Identifier: EUPL-1.2
/**
 * Installs the agent dispatcher behind the ledger (Story 70.2). Called from
 * the services-ready hook in `src/main/index.ts`, right after
 * `startAgentLedger`. The only call site of `buildAgentSurfaceServices`.
 *
 * Until it has run, the ledger keeps its default "not served yet" handler.
 * Never throws: a failure leaves that default in place and is logged.
 */
import type { ElectronServices } from '../../../core/composition/types';
import { buildAgentSurfaceServices } from '../../../core/composition/agentSurface/buildAgentSurfaceServices';
import { getElectronServices } from '../../serviceManager';
import { logger } from '../../../utils/logger';
import { setAgentLedgerCallHandler } from '../agentLedger';
import type { AgentLedgerCallHandler } from '../agentLedger';
import { createAgentDispatcher } from './agentDispatcher';

export interface InstallAgentDispatcherOptions {
  /** Defaults to the service manager's `getElectronServices`. */
  getElectronServices?: () => ElectronServices | null;
  /** Defaults to the ledger's `setAgentLedgerCallHandler`. */
  install?: (handler: AgentLedgerCallHandler | null) => void;
}

/** Builds the pack and installs the dispatcher. Resolves true when installed. */
export async function installAgentDispatcher(
  options: InstallAgentDispatcherOptions = {}
): Promise<boolean> {
  const install = options.install ?? setAgentLedgerCallHandler;
  const getServices = options.getElectronServices ?? getElectronServices;
  const services = getServices();
  if (!services) {
    logger.warn('Agent dispatcher not installed: services are not ready');
    return false;
  }
  try {
    const pack = await buildAgentSurfaceServices(services);
    install(
      createAgentDispatcher({
        services: pack,
        // Re-read through the live tree on every call (fail closed).
        getSettingsService: () =>
          getServices()?.userSettings.settingsService ?? null,
      })
    );
    logger.info('Agent dispatcher installed');
    return true;
  } catch (error) {
    logger.error('Agent dispatcher not installed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}
