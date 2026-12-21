// SPDX-License-Identifier: EUPL-1.2
/**
 * `pflow status`: version, mode and database path are local; the counts come
 * from the `crm-summary` agent tool, so they are scoped like any agent read.
 * A refused call does not fail the command: `agent_access` names the code
 * (`MCP_DISABLED`, `HOST_NOT_ENABLED`, …) and no counts are reported.
 */

import type { AgentToolCaller } from '../lib/agentCall';
import type { Mode, SuccessResponse } from '../lib/output';
import { successEnvelope } from '../lib/output';
import { MCP_SERVER_INFO } from '../../mcp/serverInfo';

/** `agent_access` when the summary call was admitted. */
export const AGENT_ACCESS_OK = 'ok';

export async function runStatus(
  agent: AgentToolCaller,
  mode: Mode,
  dbPath: string
): Promise<SuccessResponse> {
  const local = { version: MCP_SERVER_INFO.version, mode, db_path: dbPath };
  const summary = await agent.call('crm-summary', {});
  if (summary.isError) {
    return successEnvelope(
      {
        ...local,
        agent_access: summary.code,
        agent_access_message: summary.message,
      },
      mode
    );
  }
  return successEnvelope(
    { ...local, agent_access: AGENT_ACCESS_OK, summary: summary.data },
    mode
  );
}
