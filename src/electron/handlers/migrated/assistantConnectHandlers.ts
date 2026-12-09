// SPDX-License-Identifier: EUPL-1.2
/**
 * `kg:settings:connectAssistant` (Story 92.5, FR-L33, AD-30): connect one
 * named assistant in one confirmation.
 *
 * Order, in one call: grant → switch → writer.
 * 1. The host's AD-25 grant, through `AgentHostGrantService.connectHost`
 *    (`created | kept | renewed`); a write restores the host's live sessions.
 * 2. `mcp_enabled` on, only when the enforced value is off, through the
 *    audited settings write with the legacy grant step skipped: no
 *    `legacy-unnamed` grant is created and `enableLegacyOnAgentAccess()` is
 *    never called.
 * 3. Story 92.3's `registerAssistant` (loaded on first use).
 *
 * When the grant or the switch fails, the writer does not run. The writer
 * writes no consent state, and a writer failure keeps the grant (D2): the
 * renderer offers Try again, which repeats this idempotent call. The result
 * holds codes only (snake_case); the renderer words them.
 *
 * For the ChatGPT desktop app the grant goes on its host-table row id,
 * `codex-cli` (one grant shared with Codex).
 *
 * `kg:settings:approveAssistant` (Story 92.7): approve a hand-set-up
 * assistant that is waiting (a pending grant from its first call), from the
 * copyable setup or Settings. Grant → switch, the same two steps, and never
 * the writer: the user placed the entry by hand. Any closed-set host but
 * `legacy-unnamed` (the schema rejects it).
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { restoreHost } from '../../main/agentLedger';
import type { ConnectHostOutcome } from '../../../services/kg/privacy/AgentHostGrantService';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { RegisterAssistantResult } from '../../mcp/hostConfig/registerAssistant';
import type { SettingsHandlerServices } from './settings-services.types';
import { ensureAgentAccessOn } from './settingsHandlers';
import {
  resolveAssistantRegistrationEnv,
  type AssistantRegistrationEnvProvider,
} from './assistantRegistrationHandlers';

export interface AssistantConnectResult {
  consent: { status: 'granted' | 'failed'; outcome?: ConnectHostOutcome };
  access: { status: 'already_on' | 'turned_on' | 'failed' | 'skipped' };
  /** `null` when the grant or the switch failed: the writer did not run. */
  registration: RegisterAssistantResult | null;
}

/** `kg:settings:approveAssistant` data (Story 92.7): no writer step. */
export type AssistantApproveResult = Omit<
  AssistantConnectResult,
  'registration'
>;

/** After a committed grant write, clear a sticky revoke on open sessions. */
function restoreLiveSessions(hostId: AssistantHostId): void {
  try {
    restoreHost(hostId);
  } catch (error) {
    logger.warn('Could not restore the connected host sessions', {
      host_id: hostId,
      error: error instanceof Error ? error.name : typeof error,
    });
  }
}

async function grantHost(
  services: SettingsHandlerServices,
  hostId: AssistantHostId
): Promise<AssistantConnectResult['consent']> {
  const grants = services.agentHostGrantService;
  if (!grants) {
    logger.warn('Assistant not connected: grant service unavailable');
    return { status: 'failed' };
  }
  try {
    const granted = await grants.connectHost(hostId);
    if (!granted?.success || !granted.data) {
      logger.warn('Assistant grant not written', {
        host_id: hostId,
        error: granted?.error,
      });
      return { status: 'failed' };
    }
    if (granted.data !== 'kept') restoreLiveSessions(hostId);
    return { status: 'granted', outcome: granted.data };
  } catch (error) {
    logger.warn('Assistant grant not written', {
      host_id: hostId,
      error: error instanceof Error ? error.message : String(error),
    });
    return { status: 'failed' };
  }
}

export function registerAssistantConnectHandlers(
  factory: IPCHandlerFactory,
  services: SettingsHandlerServices,
  resolveEnv: AssistantRegistrationEnvProvider = resolveAssistantRegistrationEnv
): void {
  factory.register({
    channel: 'kg:settings:connectAssistant',
    schema: schemas.settings.connectAssistant,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      const hostId = params.host_id;
      const consent = await grantHost(services, hostId);
      if (consent.status === 'failed') {
        const data: AssistantConnectResult = {
          consent,
          access: { status: 'skipped' },
          registration: null,
        };
        return { success: true, data };
      }

      const access = { status: await ensureAgentAccessOn(services) };
      if (access.status === 'failed') {
        const data: AssistantConnectResult = {
          consent,
          access,
          registration: null,
        };
        return { success: true, data };
      }

      const { registerAssistant } =
        await import('../../mcp/hostConfig/registerAssistant');
      const registration = await registerAssistant(hostId, resolveEnv());
      const data: AssistantConnectResult = { consent, access, registration };
      return { success: true, data };
    },
  });

  factory.register({
    channel: 'kg:settings:approveAssistant',
    schema: schemas.settings.approveAssistant,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      const consent = await grantHost(services, params.host_id);
      const access: AssistantApproveResult['access'] =
        consent.status === 'failed'
          ? { status: 'skipped' }
          : { status: await ensureAgentAccessOn(services) };
      const data: AssistantApproveResult = { consent, access };
      return { success: true, data };
    },
  });
}
