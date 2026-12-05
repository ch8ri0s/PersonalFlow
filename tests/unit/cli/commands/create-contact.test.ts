import { describe, it, expect } from 'vitest';
import { runCreateContact } from '../../../../src/cli/commands/create-contact';
import { ErrorCode } from '../../../../src/cli/lib/output';
import { fakeCaller } from './fakeCaller';

const INPUT = { first_name: 'Jane', last_name: 'Doe', note: 'Met at a fair' };

describe('runCreateContact → add-contact', () => {
  it('passes the input through with duplicate_handling check by default', async () => {
    const data = { contact: { id: 'uuid-1' }, note_created: true };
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

  it('turns check-mode duplicates into DUPLICATE_DETECTED with data.duplicates', async () => {
    const duplicates_found = [{ id: 'existing-1', first_name: 'Jane' }];
    const agent = fakeCaller({
      isError: false,
      data: { duplicates_found, message: 'Potential duplicates found.' },
    });
    const result = await runCreateContact(agent, 'standalone', INPUT, false);
    expect(result).toEqual({
      ok: false,
      error: {
        code: ErrorCode.DUPLICATE_DETECTED,
        message: 'Potential duplicates found.',
      },
      data: { duplicates: duplicates_found },
    });
  });

  it('an empty duplicates list is a plain success', async () => {
    const agent = fakeCaller({
      isError: false,
      data: { duplicates_found: [] },
    });
    expect((await runCreateContact(agent, 'standalone', INPUT, false)).ok).toBe(
      true
    );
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
