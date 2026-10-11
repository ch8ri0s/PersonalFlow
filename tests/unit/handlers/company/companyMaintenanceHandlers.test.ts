/**
 * Unit tests for `company:deleteOrphans` IPC handler
 * (src/electron/handlers/migrated/company/companyMaintenanceHandlers.ts).
 *
 * This handler is UNTESTED prior to this file: it is not exercised by the
 * parent router test (tests/unit/handlers/companyHandlers.test.ts), which
 * only covers company:search / autoTagContacts / bulkEnrichment / getContacts.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerCompanyMaintenanceHandlers } from '../../../../src/electron/handlers/migrated/company/companyMaintenanceHandlers';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import type { CompanyHandlerServices } from '../../../../src/electron/handlers/migrated/company-services.types';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from '../helpers/handlerTestKit';

describe('companyMaintenanceHandlers', () => {
  let factory: IPCHandlerFactory;
  let services: CompanyHandlerServices;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());

    services = {
      kgEntityService: {
        deleteEntity: vi.fn(),
      },
      kgRelationshipService: {
        findOrphanedEntities: vi.fn(),
      },
      kgSearchService: {},
      kgIntelligenceService: {},
    } as any;

    registerCompanyMaintenanceHandlers(factory, services);
  });

  it('registers exactly the company:deleteOrphans channel', () => {
    expectRegisteredChannels(factory, ['company:deleteOrphans']);
  });

  describe('SERVICE_UNAVAILABLE guard', () => {
    it.each([['kgRelationshipService'], ['kgEntityService']])(
      'rejects when %s is missing',
      async (field) => {
        (services as any)[field] = undefined;
        const config = registeredHandlers.get('company:deleteOrphans');
        const result = await config.handler({ dry_run: true });

        expect(result).toEqual({
          success: false,
          error: 'Required services not available',
          code: 'SERVICE_UNAVAILABLE',
        });
      }
    );
  });

  describe('Zod schema validation', () => {
    it('rejects a non-boolean dry_run', () => {
      const config = registeredHandlers.get('company:deleteOrphans');
      const parsed = config.schema.safeParse({ dry_run: 'yes' });
      expect(parsed.success).toBe(false);
    });

    it('defaults dry_run to false when omitted', () => {
      const config = registeredHandlers.get('company:deleteOrphans');
      const parsed = config.schema.safeParse({});
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.dry_run).toBe(false);
      }
    });
  });

  describe('findOrphanedEntities failure', () => {
    it('propagates the service error message', async () => {
      services.kgRelationshipService.findOrphanedEntities.mockResolvedValue({
        success: false,
        error: 'graph traversal failed',
      });

      const config = registeredHandlers.get('company:deleteOrphans');
      const result = await config.handler({ dry_run: false });

      expect(result).toEqual({
        success: false,
        error: 'graph traversal failed',
      });
      expect(services.kgEntityService.deleteEntity).not.toHaveBeenCalled();
    });

    it('falls back to a generic error message when the service omits one', async () => {
      services.kgRelationshipService.findOrphanedEntities.mockResolvedValue({
        success: false,
      });

      const config = registeredHandlers.get('company:deleteOrphans');
      const result = await config.handler({ dry_run: false });

      expect(result.error).toBe('Failed to find orphaned companies');
    });

    it('treats a null data payload as a failure', async () => {
      services.kgRelationshipService.findOrphanedEntities.mockResolvedValue({
        success: true,
        data: null,
      });

      const config = registeredHandlers.get('company:deleteOrphans');
      const result = await config.handler({ dry_run: false });

      expect(result.success).toBe(false);
    });
  });

  describe('zero orphans found', () => {
    it('returns count:0 with no errors key set (undefined) for dry_run=false', async () => {
      services.kgRelationshipService.findOrphanedEntities.mockResolvedValue({
        success: true,
        data: [],
      });

      const config = registeredHandlers.get('company:deleteOrphans');
      const result = await config.handler({ dry_run: false });

      expect(result).toEqual({
        success: true,
        data: { count: 0, companies: [], deleted: 0, errors: undefined },
      });
      expect(services.kgEntityService.deleteEntity).not.toHaveBeenCalled();
    });
  });

  describe('dry_run=true', () => {
    it('returns a preview list without deleting anything', async () => {
      const orphans = [
        { id: 'co-1', name: 'Orphan One', properties: {} },
        { id: 'co-2', name: undefined, properties: { name: 'Orphan Two' } },
      ];
      services.kgRelationshipService.findOrphanedEntities.mockResolvedValue({
        success: true,
        data: orphans,
      });

      const config = registeredHandlers.get('company:deleteOrphans');
      const result = await config.handler({ dry_run: true });

      expect(result).toEqual({
        success: true,
        data: {
          count: 2,
          companies: [
            { id: 'co-1', name: 'Orphan One' },
            { id: 'co-2', name: 'Orphan Two' },
          ],
          deleted: 0,
          errors: undefined,
        },
      });
      expect(services.kgEntityService.deleteEntity).not.toHaveBeenCalled();
    });

    it('caps the preview list at 20 companies but reports the full count', async () => {
      const orphans = Array.from({ length: 25 }, (_, i) => ({
        id: `co-${i}`,
        name: `Orphan ${i}`,
        properties: {},
      }));
      services.kgRelationshipService.findOrphanedEntities.mockResolvedValue({
        success: true,
        data: orphans,
      });

      const config = registeredHandlers.get('company:deleteOrphans');
      const result = await config.handler({ dry_run: true });

      expect(result.data.count).toBe(25);
      expect(result.data.companies).toHaveLength(20);
      expect(result.data.deleted).toBe(0);
      expect(services.kgEntityService.deleteEntity).not.toHaveBeenCalled();
    });

    it('falls back to "Unknown" when an orphan has neither name nor properties.name', async () => {
      services.kgRelationshipService.findOrphanedEntities.mockResolvedValue({
        success: true,
        data: [{ id: 'co-nameless', name: undefined, properties: {} }],
      });

      const config = registeredHandlers.get('company:deleteOrphans');
      const result = await config.handler({ dry_run: true });

      expect(result.data.companies).toEqual([
        { id: 'co-nameless', name: 'Unknown' },
      ]);
    });
  });

  describe('dry_run=false deletion', () => {
    it('deletes every orphan and returns the exact deleted count with companies=[]', async () => {
      services.kgRelationshipService.findOrphanedEntities.mockResolvedValue({
        success: true,
        data: [
          { id: 'co-1', name: 'Orphan One', properties: {} },
          { id: 'co-2', name: 'Orphan Two', properties: {} },
        ],
      });
      services.kgEntityService.deleteEntity.mockResolvedValue({
        success: true,
      });

      const config = registeredHandlers.get('company:deleteOrphans');
      const result = await config.handler({ dry_run: false });

      expect(result).toEqual({
        success: true,
        data: { count: 2, companies: [], deleted: 2, errors: undefined },
      });
      expect(services.kgEntityService.deleteEntity).toHaveBeenCalledTimes(2);
      expect(services.kgEntityService.deleteEntity).toHaveBeenNthCalledWith(
        1,
        'co-1'
      );
      expect(services.kgEntityService.deleteEntity).toHaveBeenNthCalledWith(
        2,
        'co-2'
      );
    });

    it('records both a returned-failure and a thrown-exception in one run with distinct message formats', async () => {
      services.kgRelationshipService.findOrphanedEntities.mockResolvedValue({
        success: true,
        data: [
          { id: 'co-fail-result', name: 'Failing Result Co', properties: {} },
          { id: 'co-throws', name: 'Throwing Co', properties: {} },
          { id: 'co-ok', name: 'Healthy Co', properties: {} },
        ],
      });
      services.kgEntityService.deleteEntity
        .mockResolvedValueOnce({ success: false, error: 'FK constraint' })
        .mockRejectedValueOnce(new Error('connection reset'))
        .mockResolvedValueOnce({ success: true });

      const config = registeredHandlers.get('company:deleteOrphans');
      const result = await config.handler({ dry_run: false });

      expect(result.success).toBe(true);
      expect(result.data.count).toBe(3);
      expect(result.data.companies).toEqual([]);
      expect(result.data.deleted).toBe(1);
      expect(result.data.errors).toEqual([
        'Failed to delete Failing Result Co: FK constraint',
        'Error deleting Throwing Co: connection reset',
      ]);
    });

    it('falls back to the orphan id in the error message when name is absent', async () => {
      services.kgRelationshipService.findOrphanedEntities.mockResolvedValue({
        success: true,
        data: [{ id: 'co-nameless', name: undefined, properties: {} }],
      });
      services.kgEntityService.deleteEntity.mockResolvedValue({
        success: false,
        error: 'db error',
      });

      const config = registeredHandlers.get('company:deleteOrphans');
      const result = await config.handler({ dry_run: false });

      expect(result.data.errors).toEqual([
        'Failed to delete co-nameless: db error',
      ]);
    });
  });
});
