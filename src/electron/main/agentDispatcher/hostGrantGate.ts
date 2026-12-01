// SPDX-License-Identifier: EUPL-1.2
/**
 * The ledger's per-call gate (Story 71.3, AD-25). Replaces the 70.2 interim
 * gate. Every call is checked in the order:
 *
 *   `mcp_enabled` → host grant → tool mode → declared profile
 *
 * - `mcp_enabled` is re-read on every call; off or unreadable → `MCP_DISABLED`
 *   and no grant is read.
 * - The host grant comes from a cache cleared on every committed grant write
 *   (`hostGrantSnapshots.ts`), so a change made in the app applies to the
 *   next call without a restart; an admitted call's snapshot is remembered
 *   for the response filter (Story 72.4). An unknown host (`none`) gets a
 *   disabled pending grant and `HOST_NOT_ENABLED` (except `legacy-unnamed`,
 *   whose grant only turning agent access on creates); `pending` →
 *   `HOST_NOT_ENABLED`; `revoked` → `CONSENT_REVOKED`. There is no prompt.
 * - A tool whose resolved mode is `off` → `TOOL_OFF`.
 * - A tool outside the session's profile → `NOT_AVAILABLE_TO_HOSTS`.
 * - Story 77.4: `admittedMode` reads the tool's mode from the snapshot the
 *   call was admitted with, so the handler sees the mode the gate checked.
 *
 * Story 71.9: the grant state each call was decided on (step 2 onwards,
 * admitted or refused; `pending` for an unknown host just made pending) is
 * remembered in the shared snapshots for the first-call notifier. The
 * decision itself does not depend on it.
 *
 * An unreadable grant store or Consent throws: the dispatcher's `checkSeam`
 * turns it into a fail-closed refusal audited `failed` / `internal_error`.
 */
import {
  agentErrorResult,
  LEGACY_UNNAMED_HOST_ID,
  type AgentErrorResult,
} from '../../../shared/agentSurface/agentSurfaceTypes';
import { resolveToolMode } from '../../../shared/agentSurface/agentHostGrant';
import {
  readMcpEnabled,
  MCP_DISABLED_MESSAGE,
  MCP_ENABLED_UNREADABLE_MESSAGE,
} from '../../../mcp/consent';
import { catalogForProfile } from '../../../mcp/catalog';
import { NOT_AVAILABLE_TO_HOSTS_MESSAGE } from '../../../mcp/catalog/registerCatalog';
import {
  CONSENT_REVOKED_MESSAGE,
  HOST_NOT_ENABLED_MESSAGE,
  LEGACY_HOST_NO_GRANT_MESSAGE,
  toolOffMessage,
} from '../../../mcp/hostGrantMessages';
import type { SettingsService } from '../../../services/kg/SettingsService';
import type { AgentHostGrantService } from '../../../services/kg/privacy/AgentHostGrantService';
import type { AgentCallGate } from './dispatcherSeams';
import {
  createHostGrantSnapshots,
  type HostGrantSnapshots,
} from './hostGrantSnapshots';

/** The slice of `AgentHostGrantService` the ledger gate reads. */
export type HostGrantGateService = Pick<
  AgentHostGrantService,
  'loadState' | 'ensurePendingGrant' | 'onChange'
>;

export interface HostGrantGateOptions {
  getSettingsService: () => SettingsService | null;
  getGrantService: () => HostGrantGateService | null;
  /**
   * The snapshot cache, shared with the response filter (Story 72.4) so it
   * applies the grant this gate admitted the call with. Defaults to a
   * private one.
   */
  snapshots?: HostGrantSnapshots;
}

export function createHostGrantGate(
  options: HostGrantGateOptions
): AgentCallGate {
  const snapshots = options.snapshots ?? createHostGrantSnapshots();

  async function mcpEnabledRefusal(): Promise<AgentErrorResult | null> {
    const settings = options.getSettingsService();
    if (!settings) {
      return agentErrorResult('MCP_DISABLED', MCP_ENABLED_UNREADABLE_MESSAGE);
    }
    try {
      if (await readMcpEnabled(settings)) return null;
      return agentErrorResult('MCP_DISABLED', MCP_DISABLED_MESSAGE);
    } catch {
      return agentErrorResult('MCP_DISABLED', MCP_ENABLED_UNREADABLE_MESSAGE);
    }
  }

  return {
    async check(ctx, entry) {
      // 1. Agent access.
      const disabled = await mcpEnabledRefusal();
      if (disabled) return disabled;

      // 2. Host grant. No service, no grant: throw (fail closed).
      const service = options.getGrantService();
      if (!service) throw new Error('Agent host grants are unavailable');
      const snapshot = await snapshots.read(service, ctx.host_id);
      if (snapshot.state === 'none') {
        // `legacy-unnamed` gets no pending row: turning agent access on is
        // the only creator of its grant (decision A), and a pending row would
        // make that a no-op.
        if (ctx.host_id === LEGACY_UNNAMED_HOST_ID) {
          snapshots.rememberDecision(ctx, 'none');
          return agentErrorResult(
            'HOST_NOT_ENABLED',
            LEGACY_HOST_NO_GRANT_MESSAGE
          );
        }
        await service.ensurePendingGrant(ctx.host_id);
        snapshots.rememberDecision(ctx, 'pending');
        return agentErrorResult('HOST_NOT_ENABLED', HOST_NOT_ENABLED_MESSAGE);
      }
      snapshots.rememberDecision(ctx, snapshot.state);
      if (snapshot.state === 'pending') {
        return agentErrorResult('HOST_NOT_ENABLED', HOST_NOT_ENABLED_MESSAGE);
      }
      if (snapshot.state === 'revoked') {
        return agentErrorResult('CONSENT_REVOKED', CONSENT_REVOKED_MESSAGE);
      }

      // 3. Tool mode.
      const mode = resolveToolMode(
        snapshot.row.tool_modes,
        entry.name,
        entry.class
      );
      if (mode === 'off') {
        return agentErrorResult('TOOL_OFF', toolOffMessage(entry.name));
      }

      // 4. Declared profile.
      const inProfile = catalogForProfile(ctx.profile).some(
        (candidate) => candidate.name === entry.name
      );
      if (!inProfile) {
        return agentErrorResult(
          'NOT_AVAILABLE_TO_HOSTS',
          NOT_AVAILABLE_TO_HOSTS_MESSAGE
        );
      }
      // Story 72.4: the response filter applies this very snapshot.
      snapshots.remember(ctx, snapshot);
      return null;
    },
    admittedMode(ctx, entry) {
      const snapshot = snapshots.forCall(ctx);
      if (snapshot?.state !== 'enabled') return undefined;
      return resolveToolMode(snapshot.row.tool_modes, entry.name, entry.class);
    },
  };
}
