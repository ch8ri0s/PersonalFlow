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
import keychain from '../../../utils/keychain';
import { broadcastAgentActivityRecorded } from './agentActivityBroadcast';
import { broadcastAgentHostGrantsChanged } from './agentHostGrantsBroadcast';
import { createAgentCallAuditor } from './agentCallAuditor';
import { createAgentDispatcher } from './agentDispatcher';
import { createAgentRateLimiter } from './agentRateLimiter';
import { createGrantResponseFilter } from './dispatcherSeams';
import { createHostGrantGate } from './hostGrantGate';
import { createHostGrantSnapshots } from './hostGrantSnapshots';
import { createParamsHasher, type ParamsHashKeychain } from './paramsHash';
import type { FirstCallNotifier } from '../agentNotice/firstCallNotice';

export interface InstallAgentDispatcherOptions {
  /** Defaults to the service manager's `getElectronServices`. */
  getElectronServices?: () => ElectronServices | null;
  /** Defaults to the ledger's `setAgentLedgerCallHandler`. */
  install?: (handler: AgentLedgerCallHandler | null) => void;
  /** Where the `params_hash` key lives; defaults to the AD-12 keychain. */
  keychain?: ParamsHashKeychain;
  /**
   * Story 71.9: told about every call the gate decided, with the grant state
   * it decided on (read from the shared snapshots). Optional: without it no
   * notice is raised.
   */
  notifier?: FirstCallNotifier;
  /** Defaults to broadcasting `app:agent-activity-recorded` (Story 71.6). */
  onAgentActivityRecorded?: () => void;
  /** Defaults to broadcasting `app:agent-host-grants-changed` (Story 92.7). */
  onAgentHostGrantsChanged?: () => void;
}

/** The grant-change subscription of the last install (replaced on re-install). */
let unsubscribeGrantChanges: (() => void) | null = null;

/**
 * Story 92.7: every committed grant change reaches the renderer, fire and
 * forget. A re-install replaces the earlier subscription.
 */
function subscribeGrantChanges(
  services: ElectronServices,
  onChanged: () => void
): void {
  unsubscribeGrantChanges?.();
  unsubscribeGrantChanges = null;
  const grants = services.privacy?.agentHostGrantService;
  if (typeof grants?.onChange !== 'function') return;
  unsubscribeGrantChanges = grants.onChange(() => {
    try {
      onChanged();
    } catch (error) {
      logger.warn('Agent host grants broadcast failed', {
        error: error instanceof Error ? error.name : typeof error,
      });
    }
  });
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
  subscribeGrantChanges(
    services,
    options.onAgentHostGrantsChanged ?? broadcastAgentHostGrantsChanged
  );
  try {
    const pack = await buildAgentSurfaceServices(services);
    // Story 72.4: the gate and the filter share the grant snapshots, so the
    // filter applies the grant the gate admitted each call with.
    const snapshots = createHostGrantSnapshots();
    const { notifier } = options;
    install(
      createAgentDispatcher({
        services: pack,
        // Story 71.8: one per-host store for the app's lifetime, independent
        // of the ledger's sessions, so a reconnect resets nothing.
        limiter: createAgentRateLimiter(),
        // Re-read through the live tree on every call (fail closed).
        gate: createHostGrantGate({
          getSettingsService: () =>
            getServices()?.userSettings.settingsService ?? null,
          getGrantService: () =>
            getServices()?.privacy?.agentHostGrantService ?? null,
          snapshots,
        }),
        filter: createGrantResponseFilter({
          snapshots,
          report: (message) => logger.warn(message),
        }),
        auditor: createAgentCallAuditor({
          // No live service tree, no sink: calls then fail closed.
          getAuditLog: () => (getServices() ? pack.auditLogService : null),
          hasher: createParamsHasher({
            keychain: options.keychain ?? keychain,
          }),
          // Story 71.6: an open Agent Activity panel reloads.
          onRecorded:
            options.onAgentActivityRecorded ?? broadcastAgentActivityRecorded,
        }),
        // Story 71.9: the grant state the gate decided on, through the same
        // snapshots; fire-and-forget in the dispatcher.
        onGateDecided: notifier
          ? (ctx) =>
              notifier.noteCall(ctx.host_id, snapshots.decisionFor(ctx) ?? null)
          : undefined,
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
