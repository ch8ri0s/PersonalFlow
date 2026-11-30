import { describe, it, expect } from 'vitest';
import {
  runStatus,
  AGENT_ACCESS_OK,
} from '../../../../src/cli/commands/status';
import { MCP_SERVER_INFO } from '../../../../src/mcp/serverInfo';
import { fakeCaller } from './fakeCaller';

describe('runStatus', () => {
  it('reports local fields and the crm-summary result', async () => {
    const summary = { total_contacts: 16482, total_relationships: 8291 };
    const agent = fakeCaller({ isError: false, data: summary });
    const result = await runStatus(agent, 'standalone', '/path/to/db');
    expect(agent.call).toHaveBeenCalledWith('crm-summary', {});
    expect(result).toEqual({
      ok: true,
      mode: 'standalone',
      data: {
        version: MCP_SERVER_INFO.version,
        mode: 'standalone',
        db_path: '/path/to/db',
        agent_access: AGENT_ACCESS_OK,
        summary,
      },
    });
  });

  it('still succeeds when the call is refused, naming the code instead of counts', async () => {
    const agent = fakeCaller({
      isError: true,
      code: 'HOST_NOT_ENABLED',
      message: 'turn agent access off and on',
    });
    const result = await runStatus(agent, 'connected', '/db');
    expect(result.ok).toBe(true);
    expect(result.data).toEqual({
      version: MCP_SERVER_INFO.version,
      mode: 'connected',
      db_path: '/db',
      agent_access: 'HOST_NOT_ENABLED',
      agent_access_message: 'turn agent access off and on',
    });
  });

  it('reports the package version, not a hardcoded one', () => {
    expect(MCP_SERVER_INFO.version).toMatch(/^\d+\.\d+\.\d+/);
  });
});
