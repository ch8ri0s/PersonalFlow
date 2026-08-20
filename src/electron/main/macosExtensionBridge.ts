// SPDX-License-Identifier: EUPL-1.2
/**
 * macOS extension bridge lifecycle — Epic 64.
 *
 * Owns the two side effects that make the broker path live, so
 * `src/main/index.ts` stays a two-line call site:
 *
 *   1. register `personalFlowBroker` as a launchd agent (SMAppService), and
 *   2. open the Electron-side Unix socket the broker forwards intents to.
 *
 * Order matters. The socket is opened only after services are ready, because
 * its *existence* is the "Electron is running" signal the broker probes: an
 * earlier bind would make the broker forward intents into a process that
 * cannot serve them, instead of queueing them until it can.
 *
 * Everything here degrades quietly. A missing broker binary, a non
 * team-prefixed App Group id, or a container that cannot be created means
 * "macOS extensions are inactive this run" — never a failed app launch.
 */
import { logger } from '../../utils/logger';
import type { ExtensionIntentHandlerServices } from '../handlers/migrated/extension-intent-services.types';
import { ExtensionIntentSocketServer } from './ExtensionIntentSocketServer';
import {
  ensureBrokerRegistered,
  type BrokerRegistrationOptions,
  type BrokerRegistrationStatus,
} from './SMAppServiceRegistration';

export interface MacosExtensionBridgeStatus {
  socketListening: boolean;
  socketPath: string | null;
  registration: BrokerRegistrationStatus | 'skipped';
}

let socketServer: ExtensionIntentSocketServer | null = null;

/**
 * Starts the bridge. Safe to call more than once — a second call while the
 * socket is already open is a no-op.
 */
export async function startMacosExtensionBridge(
  services: ExtensionIntentHandlerServices,
  options: BrokerRegistrationOptions = {}
): Promise<MacosExtensionBridgeStatus> {
  if (process.platform !== 'darwin') {
    return {
      socketListening: false,
      socketPath: null,
      registration: 'skipped',
    };
  }

  const registration = await ensureBrokerRegistered(options);

  if (!socketServer) {
    socketServer = new ExtensionIntentSocketServer({ services });
  }
  const socketListening = socketServer.isListening
    ? true
    : await socketServer.start();

  if (!socketListening) {
    logger.warn(
      'macOS extension bridge inactive: intents will queue in the broker until the socket is available'
    );
  }

  return {
    socketListening,
    socketPath: socketServer.socketPath,
    registration,
  };
}

/** Closes the socket so the broker starts queueing rather than failing. */
export async function stopMacosExtensionBridge(): Promise<void> {
  if (!socketServer) return;
  await socketServer.stop();
  socketServer = null;
}

/** Test seam / diagnostics. */
export function getMacosExtensionSocketServer(): ExtensionIntentSocketServer | null {
  return socketServer;
}
