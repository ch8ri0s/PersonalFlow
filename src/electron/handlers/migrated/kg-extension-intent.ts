// SPDX-License-Identifier: EUPL-1.2
/**
 * macOS extension intent IPC handler — Epic 64, channel `kg:extension-intent`.
 *
 * One flat channel carries every extension intent (`add_contact`,
 * `log_interaction`, `search_network`, `capture_from_share`, `get_contacts`,
 * `ping`) as `{ intent_type, payload }` — the shape
 * `specs/001-macos-extensions-phase1/spec.md` pins for the broker → Electron
 * hop, and the reason the Electron surface does not grow a channel per intent.
 *
 * Two callers reach this logic:
 *   1. `personalFlowBroker` over the Unix socket, via
 *      `src/electron/main/ExtensionIntentSocketServer.ts`, which calls the
 *      exported {@link executeExtensionIntent} directly (a launchd agent has
 *      no `ipcRenderer`, so it cannot invoke the channel).
 *   2. This factory-registered IPC channel, which is what makes the same path
 *      exercisable from inside the app (diagnostics, tests, future in-app
 *      "run intent" tooling).
 *
 * Handler stays thin: Zod at the boundary, delegate to
 * `ExtensionIntentService`, return its `ServiceResult`.
 */
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { schemas } from '../../validation/schemas';
import { extensionIntentPayloadSchemas } from '../../validation/extensionSchemas';
import { logger } from '../../../utils/logger';
import { ExtensionIntentService } from '../../../services/kg/extensions/ExtensionIntentService';
import type {
  ExtensionIntentRequest,
  ExtensionIntentType,
} from '../../../services/kg/extensions/ExtensionIntentService.types';
import type {
  ExtensionIntentHandlerServices,
  ExtensionIntentServiceBag,
} from './extension-intent-services.types';

/**
 * Channel name, kept in sync with the literal passed to `factory.register`
 * below by `extensionIntentHandlers.test.ts`.
 *
 * The registration deliberately repeats the literal rather than using this
 * constant: the repo's IPC-contract scanner
 * (`tests/unit/architecture/ipc-contract-integrity.test.ts`) extracts channel
 * names by matching string literals in the register call, so registering
 * through a constant alone would hide the channel from the duplicate-channel,
 * preload-allowlist and security-whitelist checks.
 */
export const EXTENSION_INTENT_CHANNEL = 'kg:extension-intent';

let cachedService: ExtensionIntentService | null = null;
let cachedBagKey = '';

/**
 * Builds (and memoizes) the intent service from the narrow services bag.
 *
 * Re-created when the underlying collaborators change identity — services are
 * null during early boot and filled in later, so a service captured too early
 * would keep answering SERVICE_UNAVAILABLE forever.
 */
export function getExtensionIntentService(
  services: ExtensionIntentHandlerServices
): ExtensionIntentService {
  const bag: ExtensionIntentServiceBag = {
    entityService: services.kgEntityService ?? null,
    searchService: services.kgSearchService ?? null,
    observationRepository: services.observationRepository ?? null,
  };
  const key = [
    bag.entityService ? 'e' : '-',
    bag.searchService ? 's' : '-',
    bag.observationRepository ? 'o' : '-',
  ].join('');

  if (!cachedService || cachedBagKey !== key) {
    cachedService = new ExtensionIntentService(bag);
    cachedBagKey = key;
  }
  return cachedService;
}

/** Test seam: drops the memoized service between suites. */
export function resetExtensionIntentService(): void {
  cachedService = null;
  cachedBagKey = '';
}

/**
 * Validates and executes one intent.
 *
 * Exported because the socket server (broker path) needs exactly this, minus
 * the IPC envelope.
 */
export async function executeExtensionIntent(
  services: ExtensionIntentHandlerServices,
  rawParams: unknown
): Promise<ServiceResult<Record<string, unknown>>> {
  const envelope = schemas.extension.intent.safeParse(rawParams);
  if (!envelope.success) {
    return {
      success: false,
      error: `Invalid extension intent: ${envelope.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', ')}`,
      code: 'INVALID_INTENT',
    };
  }

  const intentType = envelope.data.intent_type as ExtensionIntentType;
  const payloadSchema = extensionIntentPayloadSchemas[intentType];
  const payload = payloadSchema.safeParse(envelope.data.payload ?? {});
  if (!payload.success) {
    return {
      success: false,
      error: `Invalid params for ${intentType}: ${payload.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', ')}`,
      code: 'INVALID_PARAMS',
    };
  }

  const request: ExtensionIntentRequest = {
    intent_type: intentType,
    payload: payload.data as Record<string, unknown>,
    source_app: envelope.data.source_app,
  };

  try {
    return await getExtensionIntentService(services).execute(request);
  } catch (error) {
    logger.error('Extension intent execution failed', {
      intent_type: intentType,
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Extension intent failed',
      code: 'INTERNAL_ERROR',
    };
  }
}

export function registerExtensionIntentHandlers(
  factory: IPCHandlerFactory,
  services: ExtensionIntentHandlerServices
): void {
  factory.register({
    channel: 'kg:extension-intent',
    // The envelope is re-validated inside `executeExtensionIntent` so the
    // socket path (which never passes through the factory) gets the identical
    // check; registering it here keeps the factory's rejection behaviour for
    // the IPC path.
    schema: schemas.extension.intent,
    rateLimit: { maxRequests: 120, windowMs: 60_000 },
    handler: async (params) => {
      logger.debug('Extension intent received over IPC', {
        intent_type: (params as { intent_type?: string })?.intent_type,
      });
      return executeExtensionIntent(services, params);
    },
  });
}
