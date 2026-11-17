// SPDX-License-Identifier: EUPL-1.2
/**
 * sensitivityClient — Story 72.1. The REAL client against the REAL handler
 * schemas: each renderer call must reach a registered `kg:sensitivity:*`
 * channel with a snake_case payload the strict Zod schema accepts, and the
 * snake_case answer must come back camelCase. Hook and table tests mock the
 * client and handler tests bypass it, so only this test crosses the bridge.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ZodTypeAny } from 'zod';
import { sensitivityClient } from '../../../src/renderer/src/ipc/clients';
import { registerSensitivityHandlers } from '../../../src/electron/handlers/migrated/sensitivityHandlers';

const invoke = vi.fn();

function registeredSchemas(): Map<string, ZodTypeAny> {
  const schemas = new Map<string, ZodTypeAny>();
  registerSensitivityHandlers(
    {
      register: (config: { channel: string; schema: ZodTypeAny }) =>
        schemas.set(config.channel, config.schema),
    } as never,
    { entitySensitivityService: null }
  );
  return schemas;
}

beforeEach(() => {
  invoke.mockReset();
  Object.defineProperty(globalThis, 'window', {
    value: { kg: { invoke, on: vi.fn(), off: vi.fn() } },
    writable: true,
    configurable: true,
  });
});

afterEach(() => {
  Object.defineProperty(globalThis, 'window', {
    value: {},
    writable: true,
    configurable: true,
  });
});

describe('sensitivityClient', () => {
  const schemas = registeredSchemas();

  function sentPayload(channel: string): unknown {
    expect(invoke).toHaveBeenCalledTimes(1);
    const [sentChannel, payload] = invoke.mock.calls[0];
    expect(sentChannel).toBe(channel);
    const schema = schemas.get(channel);
    expect(schema, `${channel} is registered`).toBeDefined();
    expect(schema!.safeParse(payload).success).toBe(true);
    return payload;
  }

  it('get → kg:sensitivity:get with { entity_id }, answer in camelCase', async () => {
    invoke.mockResolvedValue({
      success: true,
      data: { entity_id: 'c1', sensitive: true },
    });

    const result = await sensitivityClient.get({ entityId: 'c1' });

    expect(sentPayload('kg:sensitivity:get')).toEqual({ entity_id: 'c1' });
    expect(result).toEqual({
      success: true,
      data: { entityId: 'c1', sensitive: true },
    });
  });

  it('set → kg:sensitivity:set with { entity_id, sensitive }', async () => {
    invoke.mockResolvedValue({
      success: true,
      data: { entity_id: 'c1', sensitive: false, changed: true },
    });

    const result = await sensitivityClient.set({
      entityId: 'c1',
      sensitive: false,
    });

    expect(sentPayload('kg:sensitivity:set')).toEqual({
      entity_id: 'c1',
      sensitive: false,
    });
    expect(result.data).toEqual({
      entityId: 'c1',
      sensitive: false,
      changed: true,
    });
  });

  it('getMany → kg:sensitivity:getMany with { entity_ids }', async () => {
    invoke.mockResolvedValue({ success: true, data: ['c2'] });

    const result = await sensitivityClient.getMany({
      entityIds: ['c1', 'c2'],
    });

    expect(sentPayload('kg:sensitivity:getMany')).toEqual({
      entity_ids: ['c1', 'c2'],
    });
    expect(result).toEqual({ success: true, data: ['c2'] });
  });
});
