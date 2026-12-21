// SPDX-License-Identifier: EUPL-1.2
/** Story 11.2 AC-012 — kg:strength:{get,recompute,list} handlers. */
import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import { registerStrengthHandlers } from '../../../../src/electron/handlers/migrated/strengthHandlers';
import { bindServiceRequirement } from '../../../../src/electron/handlers/serviceRequirement';

interface Registered {
  schema: z.ZodTypeAny;
  handler: (p: any) => Promise<any>;
}

function setup(services: any) {
  const map = new Map<string, Registered>();
  const factory = {
    register: (c: any) =>
      map.set(c.channel, { ...c, handler: bindServiceRequirement(c) }),
  };
  registerStrengthHandlers(factory as any, services);
  return map;
}

const ID = '00000000-0000-0000-0000-000000000001';

describe('registerStrengthHandlers', () => {
  it('registers the three channels', () => {
    const map = setup({});
    expect([...map.keys()].sort()).toEqual([
      'kg:strength:get',
      'kg:strength:list',
      'kg:strength:recompute',
    ]);
  });

  it.each([
    ['kg:strength:get', { contact_id: ID }],
    ['kg:strength:recompute', { contact_id: ID }],
    ['kg:strength:list', { contact_ids: [ID] }],
  ])(
    '%s returns SERVICE_UNAVAILABLE when the service is missing',
    async (channel, params) => {
      const map = setup({});
      const r = await map.get(channel)!.handler(params);
      expect(r.success).toBe(false);
      expect(r.code).toBe('SERVICE_UNAVAILABLE');
    }
  );

  it('get delegates to the service', async () => {
    const score = { contact_id: ID, score: 70 };
    const svc = {
      get: vi.fn().mockReturnValue({ success: true, data: score }),
    };
    const map = setup({ relationshipScoreService: svc });
    const r = await map.get('kg:strength:get')!.handler({ contact_id: ID });
    expect(svc.get).toHaveBeenCalledWith(ID);
    expect(r).toEqual({ success: true, data: score });
  });

  it('recompute delegates and relays a NOT_FOUND failure', async () => {
    const svc = {
      recompute: vi
        .fn()
        .mockReturnValue({ success: false, error: 'x', code: 'NOT_FOUND' }),
    };
    const map = setup({ relationshipScoreService: svc });
    const r = await map
      .get('kg:strength:recompute')!
      .handler({ contact_id: ID });
    expect(svc.recompute).toHaveBeenCalledWith(ID);
    expect(r.code).toBe('NOT_FOUND');
  });

  it('list passes ids through, and omits them for "all"', async () => {
    const svc = { list: vi.fn().mockReturnValue({ success: true, data: [] }) };
    const map = setup({ relationshipScoreService: svc });
    await map.get('kg:strength:list')!.handler({ contact_ids: [ID] });
    expect(svc.list).toHaveBeenLastCalledWith([ID]);
    await map.get('kg:strength:list')!.handler({});
    expect(svc.list).toHaveBeenLastCalledWith(undefined);
  });

  it('validates input with Zod at the boundary', () => {
    const map = setup({});
    const get = map.get('kg:strength:get')!.schema;
    expect(get.safeParse({}).success).toBe(false);
    expect(get.safeParse({ contact_id: '' }).success).toBe(false);
    expect(get.safeParse({ contact_id: ID }).success).toBe(true);
    const list = map.get('kg:strength:list')!.schema;
    expect(list.safeParse({ contact_ids: 'x' }).success).toBe(false);
    expect(list.safeParse({ contact_ids: ['a', ''] }).success).toBe(false);
    expect(list.safeParse({}).success).toBe(true);
  });
});
