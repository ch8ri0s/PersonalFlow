import { describe, it, expect } from 'vitest';
import {
  runNetwork,
  networkInputSchema,
} from '../../../../src/cli/commands/network';
import { fakeCaller } from './fakeCaller';

describe('runNetwork → get-network', () => {
  it('maps entity_id to contact_id and passes depth', async () => {
    const data = { center: { id: 'c1' }, connections: [], total: 0 };
    const agent = fakeCaller({ isError: false, data });
    const result = await runNetwork(agent, 'standalone', {
      entity_id: 'c1',
      depth: 2,
    });
    expect(agent.call).toHaveBeenCalledWith('get-network', {
      contact_id: 'c1',
      depth: 2,
    });
    expect(result).toEqual({ ok: true, mode: 'standalone', data });
  });

  it('accepts depth 1–2 only, defaulting to 1, from flag strings', () => {
    expect(networkInputSchema.parse({ entity_id: 'c1' }).depth).toBe(1);
    expect(
      networkInputSchema.parse({ entity_id: 'c1', depth: '2' }).depth
    ).toBe(2);
    expect(
      networkInputSchema.safeParse({ entity_id: 'c1', depth: '3' }).success
    ).toBe(false);
  });

  it('rejects relation_type, which the tool cannot filter on', () => {
    expect(
      networkInputSchema.safeParse({ entity_id: 'c1', relation_type: 'knows' })
        .success
    ).toBe(false);
  });
});
