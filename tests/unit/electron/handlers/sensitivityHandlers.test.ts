// SPDX-License-Identifier: EUPL-1.2
/** Story 72.1 — kg:sensitivity:{get,set,getMany}, the renderer-only write path. */
import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import {
  registerSensitivityHandlers,
  MAX_SENSITIVITY_BATCH,
} from '../../../../src/electron/handlers/migrated/sensitivityHandlers';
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
  registerSensitivityHandlers(factory as any, services);
  return map;
}

const ID = '00000000-0000-0000-0000-000000000001';

describe('registerSensitivityHandlers', () => {
  it('registers the three channels', () => {
    expect([...setup({}).keys()].sort()).toEqual([
      'kg:sensitivity:get',
      'kg:sensitivity:getMany',
      'kg:sensitivity:set',
    ]);
  });

  it.each([
    ['kg:sensitivity:get', { entity_id: ID }],
    ['kg:sensitivity:set', { entity_id: ID, sensitive: true }],
    ['kg:sensitivity:getMany', { entity_ids: [ID] }],
  ])(
    '%s returns SERVICE_UNAVAILABLE when the service is missing',
    async (channel, params) => {
      const r = await setup({}).get(channel)!.handler(params);
      expect(r.success).toBe(false);
      expect(r.code).toBe('SERVICE_UNAVAILABLE');
    }
  );

  it('get, set and getMany delegate to the service', async () => {
    const svc = {
      getSensitivity: vi.fn().mockResolvedValue({
        success: true,
        data: { entity_id: ID, sensitive: true },
      }),
      setSensitive: vi.fn().mockResolvedValue({
        success: true,
        data: { entity_id: ID, sensitive: false, changed: true },
      }),
      getSensitiveIds: vi.fn().mockResolvedValue({ success: true, data: [ID] }),
    };
    const map = setup({ entitySensitivityService: svc });

    expect(
      await map.get('kg:sensitivity:get')!.handler({ entity_id: ID })
    ).toEqual({ success: true, data: { entity_id: ID, sensitive: true } });
    expect(svc.getSensitivity).toHaveBeenCalledWith(ID);

    const set = await map
      .get('kg:sensitivity:set')!
      .handler({ entity_id: ID, sensitive: false });
    expect(svc.setSensitive).toHaveBeenCalledWith({
      entity_id: ID,
      sensitive: false,
    });
    expect(set.data.changed).toBe(true);

    expect(
      await map.get('kg:sensitivity:getMany')!.handler({ entity_ids: [ID] })
    ).toEqual({ success: true, data: [ID] });
    expect(svc.getSensitiveIds).toHaveBeenCalledWith([ID]);
  });

  it('schemas reject malformed input', () => {
    const map = setup({});
    const get = map.get('kg:sensitivity:get')!.schema;
    const set = map.get('kg:sensitivity:set')!.schema;
    const many = map.get('kg:sensitivity:getMany')!.schema;

    expect(get.safeParse({ entity_id: '' }).success).toBe(false);
    expect(set.safeParse({ entity_id: ID }).success).toBe(false);
    expect(set.safeParse({ entity_id: ID, sensitive: 'yes' }).success).toBe(
      false
    );
    expect(
      set.safeParse({ entity_id: ID, sensitive: true, extra: 1 }).success
    ).toBe(false);
    expect(many.safeParse({ entity_ids: [] }).success).toBe(true);
  });

  it(`getMany caps the batch at ${MAX_SENSITIVITY_BATCH} ids`, () => {
    const many = setup({}).get('kg:sensitivity:getMany')!.schema;
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `id-${i}`);
    expect(MAX_SENSITIVITY_BATCH).toBe(500);
    expect(many.safeParse({ entity_ids: ids(500) }).success).toBe(true);
    expect(many.safeParse({ entity_ids: ids(501) }).success).toBe(false);
  });
});
