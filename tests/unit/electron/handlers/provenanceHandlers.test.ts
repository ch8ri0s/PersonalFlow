// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { registerProvenanceHandlers } from '../../../../src/electron/handlers/migrated/provenanceHandlers';
import { bindServiceRequirement } from '../../../../src/electron/handlers/serviceRequirement';

describe('registerProvenanceHandlers', () => {
  it('registers kg:provenance:getByEntity', () => {
    const registeredHandlers = new Map<string, Function>();
    const mockFactory = {
      register: (config: any) =>
        registeredHandlers.set(config.channel, bindServiceRequirement(config)),
    };
    const mockServices = {
      kgProvenanceService: { getByEntity: vi.fn() },
    };
    registerProvenanceHandlers(mockFactory as any, mockServices as any);
    expect(registeredHandlers.has('kg:provenance:getByEntity')).toBe(true);
  });

  it('returns SERVICE_UNAVAILABLE when service is missing', async () => {
    const registeredHandlers = new Map<string, Function>();
    const mockFactory = {
      register: (config: any) =>
        registeredHandlers.set(config.channel, bindServiceRequirement(config)),
    };
    registerProvenanceHandlers(mockFactory as any, {} as any);
    const handler = registeredHandlers.get('kg:provenance:getByEntity');
    const result = await handler({
      entity_id: '00000000-0000-0000-0000-000000000001',
    });
    expect(result.success).toBe(false);
    expect(result.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('delegates to service and returns its result', async () => {
    const registeredHandlers = new Map<string, Function>();
    const mockFactory = {
      register: (config: any) =>
        registeredHandlers.set(config.channel, bindServiceRequirement(config)),
    };
    const mockRows = [
      {
        entity_id: 'e1',
        field: 'first_name',
        source: 'manual',
        confidence: 1,
        set_at: 1000,
      },
    ];
    const mockServices = {
      kgProvenanceService: {
        getByEntity: vi
          .fn()
          .mockResolvedValue({ success: true, data: mockRows }),
      },
    };
    registerProvenanceHandlers(mockFactory as any, mockServices as any);
    const handler = registeredHandlers.get('kg:provenance:getByEntity');
    const result = await handler({
      entity_id: '00000000-0000-0000-0000-000000000001',
    });
    expect(result.success).toBe(true);
    expect(result.data).toEqual(mockRows);
    expect(mockServices.kgProvenanceService.getByEntity).toHaveBeenCalledWith(
      '00000000-0000-0000-0000-000000000001'
    );
  });
});
