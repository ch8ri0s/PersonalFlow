// SPDX-License-Identifier: EUPL-1.2
/**
 * Inferred-connection IPC handler tests — registration + forwarding.
 *
 * Verifies the three kg:relation inference channels register with the right
 * schema/rate-limit, forward params (and the request userId) to
 * RelationshipInferenceService, and degrade to SERVICE_UNAVAILABLE when the
 * service is absent.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerRelationInferenceHandlers } from '../../../src/electron/handlers/migrated/relationInferenceHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { RelationInferenceHandlerServices } from '../../../src/electron/handlers/migrated/relation-inference-services.types';
import { bindServiceRequirement } from '../../../src/electron/handlers/serviceRequirement';

vi.mock('../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const CONTEXT = { requestId: 'req_1', source: 'ipc:test', userId: 'user-1' };

describe('Relation inference IPC handlers', () => {
  let factory: IPCHandlerFactory;
  let registered: Map<string, any>;
  let service: {
    inferConnections: ReturnType<typeof vi.fn>;
    promoteInferred: ReturnType<typeof vi.fn>;
    dismissInferred: ReturnType<typeof vi.fn>;
  };
  let services: RelationInferenceHandlerServices;

  beforeEach(() => {
    registered = new Map();
    factory = {
      register: vi.fn((config) =>
        registered.set(config.channel, {
          ...config,
          handler: bindServiceRequirement(config),
        })
      ),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    service = {
      inferConnections: vi.fn().mockResolvedValue({ success: true, data: [] }),
      promoteInferred: vi.fn().mockResolvedValue({
        success: true,
        data: { relation_id: 'r1', already_existed: false },
      }),
      dismissInferred: vi
        .fn()
        .mockResolvedValue({ success: true, data: { suppressed: true } }),
    };
    services = { kgRelationshipInferenceService: service as any };
    registerRelationInferenceHandlers(factory, services);
  });

  it('registers the three kg:relation inference channels', () => {
    expect([...registered.keys()].sort((a, b) => a.localeCompare(b))).toEqual([
      'kg:relation:dismissInferred',
      'kg:relation:inferConnections',
      'kg:relation:promoteInferred',
    ]);
    for (const cfg of registered.values()) {
      expect(cfg.schema).toBeDefined();
      expect(cfg.rateLimit).toBeDefined();
      expect(cfg.handler).toBeInstanceOf(Function);
    }
  });

  it('inferConnections forwards options to the service', async () => {
    const handler = registered.get('kg:relation:inferConnections').handler;
    await handler(
      { contact_id: 'c1', size_cap: 8, floor: 0.4, half_life_months: 6 },
      undefined,
      CONTEXT
    );
    expect(service.inferConnections).toHaveBeenCalledWith({
      contact_id: 'c1',
      size_cap: 8,
      floor: 0.4,
      half_life_months: 6,
    });
  });

  it('promoteInferred forwards the request and the context userId', async () => {
    const handler = registered.get('kg:relation:promoteInferred').handler;
    const result = await handler(
      {
        from_entity_id: 'a',
        to_entity_id: 'b',
        signal_type: 'co_attendance',
        confidence: 0.6,
        evidence: 'Co-attended 2 meetings',
      },
      undefined,
      CONTEXT
    );
    expect(service.promoteInferred).toHaveBeenCalledWith(
      expect.objectContaining({ from_entity_id: 'a', to_entity_id: 'b' }),
      'user-1'
    );
    expect(result.success).toBe(true);
  });

  it('dismissInferred forwards the request and the context userId', async () => {
    const handler = registered.get('kg:relation:dismissInferred').handler;
    await handler(
      { from_entity_id: 'a', to_entity_id: 'b', signal_type: 'co_attendance' },
      undefined,
      CONTEXT
    );
    expect(service.dismissInferred).toHaveBeenCalledWith(
      { from_entity_id: 'a', to_entity_id: 'b', signal_type: 'co_attendance' },
      'user-1'
    );
  });

  it('returns SERVICE_UNAVAILABLE when the inference service is absent', async () => {
    registered = new Map();
    registerRelationInferenceHandlers(factory, {
      kgRelationshipInferenceService: null,
    });
    for (const channel of [
      'kg:relation:inferConnections',
      'kg:relation:promoteInferred',
      'kg:relation:dismissInferred',
    ]) {
      const handler = registered.get(channel).handler;
      const result = await handler({}, undefined, CONTEXT);
      expect(result.success).toBe(false);
      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    }
  });
});
