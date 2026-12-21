import { describe, it, expect } from 'vitest';
import {
  runSearch,
  searchInputSchema,
} from '../../../../src/cli/commands/search';
import { fakeCaller } from './fakeCaller';

describe('runSearch → search-graph', () => {
  it('passes query and limit, and the tool result through as data', async () => {
    const data = { results: [{ id: 'c1' }], total: 1, via: 'PersonalFLOW' };
    const agent = fakeCaller({ isError: false, data });
    const result = await runSearch(agent, 'standalone', {
      query: 'pm',
      limit: 5,
    });
    expect(agent.call).toHaveBeenCalledWith('search-graph', {
      query: 'pm',
      limit: 5,
    });
    expect(result).toEqual({ ok: true, mode: 'standalone', data });
  });

  it('omits limit when not given, so the tool default applies', async () => {
    const agent = fakeCaller({ isError: false, data: {} });
    await runSearch(agent, 'standalone', { query: 'pm' });
    expect(agent.call).toHaveBeenCalledWith('search-graph', { query: 'pm' });
  });

  it('reports a refusal as an error envelope', async () => {
    const agent = fakeCaller({
      isError: true,
      code: 'MCP_DISABLED',
      message: 'off',
    });
    expect(await runSearch(agent, 'standalone', { query: 'pm' })).toEqual({
      ok: false,
      error: { code: 'MCP_DISABLED', message: 'off' },
    });
  });

  it('caps limit at the tool maximum of 25 and coerces flag strings', () => {
    expect(
      searchInputSchema.safeParse({ query: 'a', limit: '26' }).success
    ).toBe(false);
    expect(searchInputSchema.parse({ query: 'a', limit: '25' }).limit).toBe(25);
  });
});
