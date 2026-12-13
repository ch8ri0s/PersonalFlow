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
 * `legacy-unnamed` and the label-only `chatgpt-desktop` (the schema rejects
 * them). Main approves only a host that is waiting (`pending`) or already
 * enabled (`kept`): a host Ignored meanwhile (`revoked`) or one that never
 * called (`none`) is refused as a failed consent, so a dialog left open
 * across an Ignore cannot renew the host.
 *
 * `kg:settings:revokeAssistant` (Story 92.8): revoke one assistant, then
 * remove its entry. Revoke → writer, in that order:
 * 1. `AgentHostGrantService.revokeHost`, then the ledger tells the host's
 *    live sessions (as the privacy handlers do). A host already `revoked`
 *    is not written again (`outcome: 'already'`).
 * 2. Only after that write committed, `unregisterAssistant` (loaded on
 *    first use) removes the host's `personalflow` entry and copied skills.
 * A failed revoke runs no writer. A failed removal keeps the grant revoked;
 * the renderer shows the leftover with Try again, which sends
 * `retry_removal: true`: no revoke, and the removal runs only while the host
 * is still `revoked` (any other or unreadable state is refused untouched),
 * so a stale Try again cannot act on a host the user re-enabled.
 *
 * Story 92.9: connect and revoke run in the host's write chain
 * (`runForHost`), shared with register and the launch repair, so a repair
 * never writes between a revoke and its removal. A revoke's removal records
 * a failed step as the host's leftover in the repair store (anything else
 * clears it), a granted connect clears the host's outcome, and
 * `kg:settings:getAssistantRepairs` reads the store (codes and paths only).
 *
 * `kg:settings:revealSkillPack`: Claude Desktop's skills step leaves the
 * Skill Pack ZIP in Downloads for the user to upload. This shows that file
 * in the system file manager. Main builds the path itself (no renderer
 * path is ever opened); a missing ZIP answers `NOT_FOUND`.
 */
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { shell } from 'electron';
import { SKILL_PACK_FILE_NAME } from '../../../mcp/skill/skillPack';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import {
  restoreHost,
  revokeHost as notifyLedgerHostRevoked,
} from '../../main/agentLedger';
import type { ConnectHostOutcome } from '../../../services/kg/privacy/AgentHostGrantService';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { RegisterAssistantResult } from '../../mcp/hostConfig/registerAssistant';
import type { HostTableHostId } from '../../mcp/assistantHostTable';
import type { UnregisterAssistantResult } from '../../mcp/hostConfig/unregisterAssistant';
import type { AgentHostState } from '../../../shared/agentSurface/agentHostGrant';
import type { SettingsHandlerServices } from './settings-services.types';
import { ensureAgentAccessOn } from './settingsHandlers';
import { runForHost } from '../../mcp/hostConfig/hostWriteQueue';
import {
  clearAssistantRepairOutcome,
  listAssistantRepairOutcomes,
  recordRemovalOutcome,
} from '../../mcp/hostConfig/assistantRepairStore';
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

/** `kg:settings:revokeAssistant` data (Story 92.8): codes only. */
export interface AssistantRevokeResult {
  consent: { status: 'revoked' | 'failed'; outcome?: 'revoked' | 'already' };
  /** `null` when the revoke (or a retry's state check) failed: no fs call. */
  removal: UnregisterAssistantResult | null;
}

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

/** Whether `hostId` may be approved now: waiting or already enabled. */
async function isApprovable(
  services: SettingsHandlerServices,
  hostId: AssistantHostId
): Promise<boolean> {
  const grants = services.agentHostGrantService;
  if (!grants) return false;
  try {
    const { state } = await grants.loadState(hostId);
    if (state === 'pending' || state === 'enabled') return true;
    logger.warn('Assistant not approved: the host is not waiting', {
      host_id: hostId,
      state,
    });
    return false;
  } catch (error) {
    logger.warn('Assistant not approved: grant unreadable', {
      host_id: hostId,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/** A host's grant state, or `null` when it cannot be read (logged). */
async function readHostState(
  services: SettingsHandlerServices,
  hostId: AssistantHostId
): Promise<AgentHostState | null> {
  const grants = services.agentHostGrantService;
  if (!grants) return null;
  try {
    return (await grants.loadState(hostId)).state;
  } catch (error) {
    logger.warn('Assistant grant unreadable', {
      host_id: hostId,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/** After a committed revoke, the host's live sessions are told (logged). */
function notifyRevokedSessions(hostId: AssistantHostId): void {
  try {
    notifyLedgerHostRevoked(hostId);
  } catch (error) {
    logger.warn('Could not notify the revoked host sessions', {
      host_id: hostId,
      error: error instanceof Error ? error.name : typeof error,
    });
  }
}

/**
 * Revoke `hostId`'s grant, unless it is already revoked. An unreadable state
 * still tries the revoke: revoking is the safe direction.
 */
async function revokeGrant(
  services: SettingsHandlerServices,
  hostId: AssistantHostId
): Promise<AssistantRevokeResult['consent']> {
  const grants = services.agentHostGrantService;
  if (!grants) {
    logger.warn('Assistant not revoked: grant service unavailable');
    return { status: 'failed' };
  }
  if ((await readHostState(services, hostId)) === 'revoked') {
    return { status: 'revoked', outcome: 'already' };
  }
  try {
    const revoked = await grants.revokeHost(hostId);
    if (!revoked?.success) {
      logger.warn('Assistant grant not revoked', {
        host_id: hostId,
        error: revoked?.error,
      });
      return { status: 'failed' };
    }
  } catch (error) {
    logger.warn('Assistant grant not revoked', {
      host_id: hostId,
      error: error instanceof Error ? error.message : String(error),
    });
    return { status: 'failed' };
  }
  notifyRevokedSessions(hostId);
  return { status: 'revoked', outcome: 'revoked' };
}

/** A Try again runs the removal only while the host is still revoked. */
async function confirmStillRevoked(
  services: SettingsHandlerServices,
  hostId: AssistantHostId
): Promise<AssistantRevokeResult['consent']> {
  const state = await readHostState(services, hostId);
  if (state === 'revoked') return { status: 'revoked', outcome: 'already' };
  logger.warn('Assistant removal retry refused: the host is not revoked', {
    host_id: hostId,
    state,
  });
  return { status: 'failed' };
}

/** Log a removal step that failed (codes only: paths name the user). */
function logRemovalFailure(removal: UnregisterAssistantResult): void {
  const { server, skills } = removal;
  if (server.status !== 'failed' && skills.status !== 'failed') return;
  logger.warn('Assistant entry not fully removed', {
    host_id: removal.host_id,
    server: server.status === 'failed' ? server.code : server.status,
    skills: skills.status === 'failed' ? skills.code : skills.status,
  });
}

/**
 * The removal after a committed revoke. A throw (module load, folder
 * resolution) becomes a retryable leftover, so the renderer still offers
 * Try again; the failure shape is `removalFailed`'s, inlined to keep the
 * writer off main's startup path.
 */
async function runRemoval(
  hostId: AssistantHostId,
  resolveEnv: AssistantRegistrationEnvProvider
): Promise<UnregisterAssistantResult> {
  try {
    const { unregisterAssistant } =
      await import('../../mcp/hostConfig/unregisterAssistant');
    return await unregisterAssistant(hostId, resolveEnv());
  } catch (error) {
    logger.warn('Assistant entry removal threw', {
      host_id: hostId,
      error: error instanceof Error ? error.name : typeof error,
    });
    return {
      host_id: hostId,
      server: {
        status: 'failed',
        code: 'WRITE_FAILED',
        retryable: true,
        path: null,
      },
      skills: { status: 'skipped' },
    };
  }
}

/** Grant → switch → writer (Story 92.5), inside the host's write chain. */
async function connectAssistant(
  services: SettingsHandlerServices,
  hostId: HostTableHostId,
  resolveEnv: AssistantRegistrationEnvProvider
): Promise<{ success: true; data: AssistantConnectResult }> {
  const consent = await grantHost(services, hostId);
  if (consent.status === 'failed') {
    return {
      success: true,
      data: { consent, access: { status: 'skipped' }, registration: null },
    };
  }
  // A granted host starts fresh: a launch-repair line or leftover is stale.
  clearAssistantRepairOutcome(hostId);

  const access = { status: await ensureAgentAccessOn(services) };
  if (access.status === 'failed') {
    return { success: true, data: { consent, access, registration: null } };
  }

  const { registerAssistant } =
    await import('../../mcp/hostConfig/registerAssistant');
  const registration = await registerAssistant(hostId, resolveEnv());
  return { success: true, data: { consent, access, registration } };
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
    handler: (params) =>
      runForHost(params.host_id, () =>
        connectAssistant(services, params.host_id, resolveEnv)
      ),
  });

  factory.register({
    channel: 'kg:settings:approveAssistant',
    schema: schemas.settings.approveAssistant,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      const consent: AssistantApproveResult['consent'] = (await isApprovable(
        services,
        params.host_id
      ))
        ? await grantHost(services, params.host_id)
        : { status: 'failed' };
      const access: AssistantApproveResult['access'] =
        consent.status === 'failed'
          ? { status: 'skipped' }
          : { status: await ensureAgentAccessOn(services) };
      const data: AssistantApproveResult = { consent, access };
      return { success: true, data };
    },
  });
  factory.register({
    channel: 'kg:settings:revokeAssistant',
    schema: schemas.settings.revokeAssistant,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: (params) =>
      runForHost(params.host_id, async () => {
        const hostId = params.host_id;
        const consent = params.retry_removal
          ? await confirmStillRevoked(services, hostId)
          : await revokeGrant(services, hostId);
        if (consent.status === 'failed') {
          const data: AssistantRevokeResult = { consent, removal: null };
          return { success: true, data };
        }
        const removal = await runRemoval(hostId, resolveEnv);
        logRemovalFailure(removal);
        recordRemovalOutcome(removal);
        const data: AssistantRevokeResult = { consent, removal };
        return { success: true, data };
      }),
  });

  factory.register({
    channel: 'kg:settings:revealSkillPack',
    schema: schemas.settings.revealSkillPack,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      const zipPath = join(resolveEnv().downloadsDir, SKILL_PACK_FILE_NAME);
      try {
        await access(zipPath);
      } catch {
        return {
          success: false,
          error: 'The Skill Pack is no longer in Downloads',
          code: 'NOT_FOUND',
        };
      }
      shell.showItemInFolder(zipPath);
      return { success: true, data: true };
    },
  });

  factory.register({
    channel: 'kg:settings:getAssistantRepairs',
    schema: schemas.settings.getAssistantRepairs,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: () =>
      Promise.resolve({ success: true, data: listAssistantRepairOutcomes() }),
  });
}
