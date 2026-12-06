import { describe, it, expect } from 'vitest';
import { runCreateContact } from '../../../../src/cli/commands/create-contact';
import { fakeCaller } from './fakeCaller';

const INPUT = { first_name: 'Jane', last_name: 'Doe', note: 'Met at a fair' };

describe('runCreateContact → add-contact', () => {
  it('passes the input through with duplicate_handling check by default', async () => {
    const data = { result: 'proposed', suggestion_id: 's-1' };
    const agent = fakeCaller({ isError: false, data });
    const result = await runCreateContact(agent, 'standalone', INPUT, false);
    expect(agent.call).toHaveBeenCalledWith('add-contact', {
      ...INPUT,
      duplicate_handling: 'check',
    });
    expect(result).toEqual({ ok: true, mode: 'standalone', data });
  });

  it('maps --force to create_anyway', async () => {
    const agent = fakeCaller({ isError: false, data: {} });
    await runCreateContact(agent, 'standalone', INPUT, true);
    expect(agent.call).toHaveBeenCalledWith('add-contact', {
      ...INPUT,
      duplicate_handling: 'create_anyway',
    });
  });

  it('a proposal flagged as a possible duplicate is a success that keeps the flag', async () => {
    // Story 77.4: nothing is created until the user approves, so a flagged
    // proposal is not an error (no DUPLICATE_DETECTED, exit 0).
    const data = {
      result: 'proposed',
      suggestion_id: 's-1',
      possible_duplicate_of: 'existing-1',
      message: 'Queued for review, flagged as a possible duplicate.',
    };
    const agent = fakeCaller({ isError: false, data });
    const result = await runCreateContact(agent, 'standalone', INPUT, false);
    expect(result).toEqual({ ok: true, mode: 'standalone', data });
    expect(result.ok && 'error' in result).toBe(false);
  });

  it('a refused proposal passes through with its reason', async () => {
    const data = {
      result: 'refused',
      reason: 'already_contact',
      contact: { id: 'existing-1' },
    };
    const agent = fakeCaller({ isError: false, data });
    expect(await runCreateContact(agent, 'standalone', INPUT, false)).toEqual({
      ok: true,
      mode: 'standalone',
      data,
    });
  });

  it('reports a tool failure with its code', async () => {
    const agent = fakeCaller({
      isError: true,
      code: 'TOOL_OFF',
      message: 'locked',
    });
    const result = await runCreateContact(agent, 'standalone', INPUT, true);
    expect((result as any).error).toEqual({
      code: 'TOOL_OFF',
      message: 'locked',
    });
  });
});
