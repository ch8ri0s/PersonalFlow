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
 *   (`AgentHostGrantService.onChange`), so a change made in the app applies
 *   to the next call without a restart. An unknown host (`none`) gets a
 *   disabled pending grant and `HOST_NOT_ENABLED` (except `legacy-unnamed`,
 *   whose grant only turning agent access on creates); `pending` →
 *   `HOST_NOT_ENABLED`; `revoked` → `CONSENT_REVOKED`. There is no prompt.
 * - A tool whose resolved mode is `off` → `TOOL_OFF`.
 * - A tool outside the session's profile → `NOT_AVAILABLE_TO_HOSTS`.
 *
 * An unreadable grant store or Consent throws: the dispatcher's `checkSeam`
 * turns it into a fail-closed refusal audited `failed` / `internal_error`.
 */
import {
  agentErrorResult,
  LEGACY_UNNAMED_HOST_ID,
  type AgentErrorResult,
  type AssistantHostId,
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
import type { AgentHostGrantSnapshot } from '../../../services/kg/privacy/agentHostGrantState';
import type { AgentCallGate } from './dispatcherSeams';

/** The slice of `AgentHostGrantService` the ledger gate reads. */
export type HostGrantGateService = Pick<
  AgentHostGrantService,
  'loadState' | 'ensurePendingGrant' | 'onChange'
>;

export interface HostGrantGateOptions {
  getSettingsService: () => SettingsService | null;
  getGrantService: () => HostGrantGateService | null;
}

export function createHostGrantGate(
  options: HostGrantGateOptions
): AgentCallGate {
  const cache = new Map<AssistantHostId, AgentHostGrantSnapshot>();
  /** Bumped by every grant change: a load that straddles one is not cached. */
  let generation = 0;
  let subscribedTo: HostGrantGateService | null = null;
  let unsubscribe: (() => void) | null = null;

  /** Follow the live grant service; a replaced one is unsubscribed. */
  function subscribe(service: HostGrantGateService): void {
    if (subscribedTo === service) return;
    unsubscribe?.();
    subscribedTo = service;
    cache.clear();
    generation += 1;
    unsubscribe = service.onChange(() => {
      cache.clear();
      generation += 1;
    });
  }

  async function snapshotFor(
    service: HostGrantGateService,
    hostId: AssistantHostId
  ): Promise<AgentHostGrantSnapshot> {
    const cached = cache.get(hostId);
    if (cached) return cached;
    const startedAt = generation;
    const snapshot = await service.loadState(hostId);
    if (snapshot.state !== 'none' && startedAt === generation) {
      cache.set(hostId, snapshot);
    }
    return snapshot;
  }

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
      subscribe(service);
      const snapshot = await snapshotFor(service, ctx.host_id);
      if (snapshot.state === 'none') {
        // `legacy-unnamed` gets no pending row: turning agent access on is
        // the only creator of its grant (decision A), and a pending row would
        // make that a no-op.
        if (ctx.host_id === LEGACY_UNNAMED_HOST_ID) {
          return agentErrorResult(
            'HOST_NOT_ENABLED',
            LEGACY_HOST_NO_GRANT_MESSAGE
          );
        }
        await service.ensurePendingGrant(ctx.host_id);
        return agentErrorResult('HOST_NOT_ENABLED', HOST_NOT_ENABLED_MESSAGE);
      }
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
      return null;
    },
  };
}
