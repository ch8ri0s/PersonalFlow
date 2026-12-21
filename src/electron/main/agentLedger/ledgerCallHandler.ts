// SPDX-License-Identifier: EUPL-1.2
/**
 * The pluggable call handler behind the ledger (Story 70.1). Story 70.2 fills
 * it with the dispatcher; until then every `catalog` and `call` answers a
 * typed `TOOL_OFF` "not served yet".
 */
import { agentErrorResult } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AgentProfile } from '../../../mcp/catalog/types';

/** Who is calling: an authenticated ledger session. */
export interface AgentLedgerCallContext {
  session_id: string;
  host_id: AssistantHostId;
  profile: AgentProfile;
}

export interface AgentLedgerCallHandler {
  catalog(context: AgentLedgerCallContext): Promise<unknown>;
  call(context: AgentLedgerCallContext, params: unknown): Promise<unknown>;
  /**
   * Story 70.4: answers (and audits) a `call` the ledger refuses because its
   * call queue is full. No seam and no tool runs. When absent, the ledger
   * answers the bare `RATE_LIMITED` / queue-full result itself.
   */
  refuseBusy?(
    context: AgentLedgerCallContext,
    params: unknown
  ): Promise<unknown>;
  /**
   * Writes pending audit summaries now; the ledger calls it on stop and
   * awaits the returned writes (Story 70.6).
   */
  flush?(): void | Promise<void>;
}

export const NOT_SERVED_YET_MESSAGE =
  'PersonalFLOW does not serve agent tools over this connection yet (not served yet). Enable in PersonalFLOW once the update that serves them is installed.';

/** The default handler: typed `TOOL_OFF`, "not served yet". */
export const notServedYetCallHandler: AgentLedgerCallHandler = {
  catalog: () =>
    Promise.resolve(agentErrorResult('TOOL_OFF', NOT_SERVED_YET_MESSAGE)),
  call: () =>
    Promise.resolve(agentErrorResult('TOOL_OFF', NOT_SERVED_YET_MESSAGE)),
};
