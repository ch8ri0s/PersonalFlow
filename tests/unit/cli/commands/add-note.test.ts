import { describe, it, expect } from 'vitest';
import { runAddNote } from '../../../../src/cli/commands/add-note';
import { fakeCaller } from './fakeCaller';

describe('runAddNote → add-note', () => {
  it('maps entity_id to contact_id and passes content and heading', async () => {
    const data = { success: true, contact: { id: 'uuid-1' } };
    const agent = fakeCaller({ isError: false, data });
    const result = await runAddNote(agent, 'standalone', {
      entity_id: 'uuid-1',
      content: 'Met at VivaTech',
      heading: 'Intro',
    });
    expect(agent.call).toHaveBeenCalledWith('add-note', {
      contact_id: 'uuid-1',
      content: 'Met at VivaTech',
      heading: 'Intro',
    });
    expect(result).toEqual({ ok: true, mode: 'standalone', data });
  });

  it('omits heading when not given', async () => {
    const agent = fakeCaller({ isError: false, data: {} });
    await runAddNote(agent, 'standalone', { entity_id: 'u', content: 'c' });
    expect(agent.call).toHaveBeenCalledWith('add-note', {
      contact_id: 'u',
      content: 'c',
    });
  });

  it('reports not-found as ENTITY_NOT_FOUND', async () => {
    const agent = fakeCaller({
      isError: true,
      code: 'ENTITY_NOT_FOUND' as any,
      message: 'No PersonalFLOW record with id `x` was found.',
    });
    const result = await runAddNote(agent, 'standalone', {
      entity_id: 'x',
      content: 'c',
    });
    expect(result.ok).toBe(false);
    expect((result as any).error.code).toBe('ENTITY_NOT_FOUND');
  });
});
