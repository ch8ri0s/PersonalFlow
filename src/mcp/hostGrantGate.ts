// SPDX-License-Identifier: EUPL-1.2
/**
 * The headless MCP server's per-call gate (Story 71.3, AD-25). The headless
 * server is the `legacy-unnamed` host: it serves whatever that host's grant
 * allows, read fresh on EVERY call (no cache), so a grant change made in the
 * app applies to the next call without a restart. It never writes.
 *
 * It runs behind `installMcpEnabledGate` (`mcp_enabled` first) and the audit
 * wrapper, then checks:
 *
 *   host grant → tool mode → writer lock (writes only)
 *
 * - no row → `HOST_NOT_ENABLED`, telling the user to turn agent access off
 *   and on again (that is what creates the grant; there is no upgrade step);
 *   pending → `HOST_NOT_ENABLED`; revoked → `CONSENT_REVOKED`;
 * - a grant that cannot be read (missing table: the headless server runs no
 *   migrations; corrupt row; unreadable Consent) → `HOST_NOT_ENABLED` with a
 *   "could not confirm" message asking to open PersonalFLOW once (fail
 *   closed);
 * - a tool whose mode is `off` → `TOOL_OFF`;
 * - a write while this process lacks the AD-2 writer lock → `TOOL_OFF`.
 *
 * Named temporary divergence (C, until Epic 77 / Story 70.8): a write tool
 * whose mode is `propose` or `direct` runs exactly as before — it writes
 * directly, behind the writer lock. Only `off` refuses, so on this path the
 * label `propose` does not yet mean "queued for review". Story 77.4 ends the
 * divergence for `add-contact`: its handler queues a contact proposal in
 * every admitted mode (`direct` is treated as `propose` until 79.2), still
 * behind the writer lock, since the proposal is a database write. The
 * admission carries the tool's mode (`GateAdmission.mode`) for the handler.
 *
 * The profile check is the registration itself: a name the profile does not
 * register is refused `NOT_AVAILABLE_TO_HOSTS` by `registerCatalog`.
 */
import {
  agentErrorResult,
  LEGACY_UNNAMED_HOST_ID,
  type AgentErrorResult,
} from '../shared/agentSurface/agentSurfaceTypes';
import { resolveToolMode } from '../shared/agentSurface/agentHostGrant';
import type { AgentHostState } from '../shared/agentSurface/agentHostGrant';
import type {
  AgentHostGrantSnapshot,
  AgentHostGrantStateDeps,
} from '../services/kg/privacy/agentHostGrantState';
import { loadAgentHostGrantState } from '../services/kg/privacy/agentHostGrantState';
import type { ConsentService } from '../services/kg/privacy/ConsentService';
import type { ServiceContainer } from './types';
import {
  checkWriterLock,
  type GateAdmission,
  type GatedTool,
  type ToolGate,
} from './consent';
import {
  CONSENT_REVOKED_MESSAGE,
  HOST_NOT_ENABLED_MESSAGE,
  HOST_UNCONFIRMED_MESSAGE,
  LEGACY_HOST_NO_GRANT_MESSAGE,
  toolOffMessage,
} from './hostGrantMessages';

/** A headless host gate, plus the state line the boot log prints. */
export interface HeadlessHostGate extends ToolGate {
  /** The `legacy-unnamed` state now, or `unreadable`. Never throws. */
  describe(): Promise<AgentHostState | 'unreadable'>;
}

export interface HeadlessHostGateOptions {
  /** Reads the `legacy-unnamed` grant fresh. May throw. */
  readState: () => Promise<AgentHostGrantSnapshot>;
}

/** The refusal for `tool` under `snapshot` (null: unreadable), or null. */
function refusalFor(
  tool: GatedTool,
  snapshot: AgentHostGrantSnapshot | null
): AgentErrorResult | null {
  if (!snapshot) {
    return agentErrorResult('HOST_NOT_ENABLED', HOST_UNCONFIRMED_MESSAGE);
  }
  if (snapshot.state === 'none') {
    return agentErrorResult('HOST_NOT_ENABLED', LEGACY_HOST_NO_GRANT_MESSAGE);
  }
  if (snapshot.state === 'pending') {
    return agentErrorResult('HOST_NOT_ENABLED', HOST_NOT_ENABLED_MESSAGE);
  }
  if (snapshot.state === 'revoked') {
    return agentErrorResult('CONSENT_REVOKED', CONSENT_REVOKED_MESSAGE);
  }
  const mode = resolveToolMode(snapshot.row.tool_modes, tool.name, tool.class);
  if (mode === 'off') {
    return agentErrorResult('TOOL_OFF', toolOffMessage(tool.name));
  }
  // Divergence C (except `add-contact`, Story 77.4): `propose` / `direct`
  // writes run directly. Every non-read tool is lock-gated.
  return tool.class === 'read' ? null : checkWriterLock();
}

export function createHeadlessHostGate(
  options: HeadlessHostGateOptions
): HeadlessHostGate {
  async function read(): Promise<AgentHostGrantSnapshot | null> {
    try {
      return await options.readState();
    } catch {
      return null;
    }
  }

  /**
   * The verdict and the grant row it was read from (Story 72.4): the
   * response filter applies that very row's redaction settings.
   */
  async function admit(tool: GatedTool): Promise<GateAdmission> {
    const snapshot = await read();
    const refusal = refusalFor(tool, snapshot);
    if (refusal) return { refusal, grant: null };
    // Admitted means enabled; the guard only narrows the type.
    const row = snapshot?.state === 'enabled' ? snapshot.row : null;
    if (!row) return { refusal: null, grant: null };
    return {
      refusal: null,
      grant: row,
      // Story 77.4: the mode the call was admitted with, from the same row.
      mode: resolveToolMode(row.tool_modes, tool.name, tool.class),
    };
  }

  return {
    admit,
    async check(tool) {
      return (await admit(tool)).refusal;
    },
    async describe() {
      const snapshot = await read();
      return snapshot ? snapshot.state : 'unreadable';
    },
  };
}

/**
 * The gate over the headless services: the `agent_host_grants` repository
 * and a ConsentService built without an audit service (it can only read).
 * Missing either → every call is refused "could not confirm".
 */
export function createHeadlessHostGateFromServices(services: {
  consentService?: Pick<ConsentService, 'getHostConsent'> | null;
  /** The `agent_host_grants` row reader (the repository's `get`). */
  agentHostGrantRepository?: { get: AgentHostGrantStateDeps['getRow'] } | null;
}): HeadlessHostGate {
  return createHeadlessHostGate({
    readState: async () => {
      const { consentService, agentHostGrantRepository } = services;
      if (!consentService || !agentHostGrantRepository) {
        throw new Error('Agent host grants are unavailable');
      }
      return loadAgentHostGrantState(
        {
          getRow: (id) => agentHostGrantRepository.get(id),
          getHostConsent: (id) => consentService.getHostConsent(id),
        },
        LEGACY_UNNAMED_HOST_ID
      );
    },
  });
}

/**
 * The gate over a headless service container: the one headless reader of
 * the `agent_host_grants` repository, shared by `headlessServer.ts` and the
 * `pflow` CLI (`src/cli/lib/agentCall.ts`) so neither wires its own.
 */
export function createHeadlessHostGateForContainer(
  services: Pick<ServiceContainer, 'consentService' | 'repositoryManager'>
): HeadlessHostGate {
  return createHeadlessHostGateFromServices({
    consentService: services.consentService,
    agentHostGrantRepository: {
      get: (hostId) =>
        services.repositoryManager.getAgentHostGrantRepository().get(hostId),
    },
  });
}
