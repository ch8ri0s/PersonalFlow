// SPDX-License-Identifier: EUPL-1.2
/**
 * Sync Conflict IPC Handlers Unit Tests (Story 53.2, Task 6 / review
 * finding #6).
 *
 * `syncConflictHandlers.ts` had no direct unit test -- IPC registration was
 * covered elsewhere (the contract-integrity snapshot), but the handler
 * bodies themselves (schema rejection, the SERVICE_UNAVAILABLE branches, the
 * try/catch error-message fallback, and params round-tripping into
 * `applyResolution`) were not. This file closes that gap.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerSyncConflictHandlers } from '../../../src/electron/handlers/migrated/syncConflictHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { SyncConflictHandlerServices } from '../../../src/electron/handlers/migrated/sync-conflict-services.types';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('Sync Conflict IPC Handlers (Story 53.2)', () => {
  let factory: IPCHandlerFactory;
  let registeredHandlers: Map<string, any>;
  let services: SyncConflictHandlerServices;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());
    services = {
      syncConflictRepository: {
        listOpen: vi.fn().mockReturnValue([]),
      } as any,
      conflictResolutionService: {
        applyResolution: vi
          .fn()
          .mockReturnValue({
            outcome: 'resolved',
            appliedFields: ['first_name'],
          }),
      } as any,
    };
    registerSyncConflictHandlers(factory, services);
  });

  describe('Handler Registration', () => {
    it('registers exactly the two sync-conflict channels', () => {
      expectRegisteredChannels(factory, [
        'kg:sync:conflict:listOpen',
        'kg:sync:conflict:resolve',
      ]);
    });
  });

  describe('kg:sync:conflict:listOpen', () => {
    it('schema rejects a non-string source', () => {
      const { schema } = registeredHandlers.get('kg:sync:conflict:listOpen');
      const result = schema.safeParse({ source: 123 });
      expect(result.success).toBe(false);
    });

    it('schema rejects an empty-string source', () => {
      const { schema } = registeredHandlers.get('kg:sync:conflict:listOpen');
      const result = schema.safeParse({ source: '' });
      expect(result.success).toBe(false);
    });

    it('schema accepts an omitted source', () => {
      const { schema } = registeredHandlers.get('kg:sync:conflict:listOpen');
      expect(schema.safeParse({}).success).toBe(true);
    });

    it('returns SERVICE_UNAVAILABLE when the repository is absent', async () => {
      registerSyncConflictHandlers(factory, {});
      const { handler } = registeredHandlers.get('kg:sync:conflict:listOpen');
      const result = await handler({});
      expect(result).toMatchObject({
        success: false,
        error: 'Sync conflict service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('lists conflicts scoped to source when provided, unscoped otherwise', async () => {
      const { handler } = registeredHandlers.get('kg:sync:conflict:listOpen');

      await handler({});
      expect(services.syncConflictRepository!.listOpen).toHaveBeenCalledWith(
        undefined
      );

      await handler({ source: 'apple:default' });
      expect(services.syncConflictRepository!.listOpen).toHaveBeenCalledWith({
        source: 'apple:default',
      });
    });

    it('returns the repository result on success', async () => {
      const conflicts = [{ id: 'c1' }];
      (services.syncConflictRepository!.listOpen as any).mockReturnValue(
        conflicts
      );
      const { handler } = registeredHandlers.get('kg:sync:conflict:listOpen');
      const result = await handler({});
      expect(result).toEqual({ success: true, data: conflicts });
    });

    it('falls back to a generic message when a thrown value is not an Error', async () => {
      (services.syncConflictRepository!.listOpen as any).mockImplementation(
        () => {
          throw 'boom'; // exercising the non-Error fallback branch
        }
      );
      const { handler } = registeredHandlers.get('kg:sync:conflict:listOpen');
      const result = await handler({});
      expect(result).toMatchObject({
        success: false,
        error: 'Failed to list open sync conflicts',
      });
    });

    it('surfaces the Error message when the repository throws an Error', async () => {
      (services.syncConflictRepository!.listOpen as any).mockImplementation(
        () => {
          throw new Error('db exploded');
        }
      );
      const { handler } = registeredHandlers.get('kg:sync:conflict:listOpen');
      const result = await handler({});
      expect(result).toMatchObject({ success: false, error: 'db exploded' });
    });
  });

  describe('kg:sync:conflict:resolve', () => {
    it('schema rejects a missing conflict_id', () => {
      const { schema } = registeredHandlers.get('kg:sync:conflict:resolve');
      const result = schema.safeParse({ per_field_choices: {} });
      expect(result.success).toBe(false);
    });

    it('schema rejects an empty-string conflict_id', () => {
      const { schema } = registeredHandlers.get('kg:sync:conflict:resolve');
      const result = schema.safeParse({
        conflict_id: '',
        per_field_choices: {},
      });
      expect(result.success).toBe(false);
    });

    it('schema rejects a per_field_choices value outside local/remote', () => {
      const { schema } = registeredHandlers.get('kg:sync:conflict:resolve');
      const result = schema.safeParse({
        conflict_id: 'c1',
        per_field_choices: { first_name: 'bogus' },
      });
      expect(result.success).toBe(false);
    });

    it('schema accepts an empty per_field_choices object (service layer is the guard)', () => {
      const { schema } = registeredHandlers.get('kg:sync:conflict:resolve');
      const result = schema.safeParse({
        conflict_id: 'c1',
        per_field_choices: {},
      });
      expect(result.success).toBe(true);
    });

    it('returns SERVICE_UNAVAILABLE when the resolution service is absent', async () => {
      registerSyncConflictHandlers(factory, {});
      const { handler } = registeredHandlers.get('kg:sync:conflict:resolve');
      const result = await handler({
        conflict_id: 'c1',
        per_field_choices: {},
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Conflict resolution service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('round-trips params into applyResolution(conflictId, { perFieldChoices })', async () => {
      const { handler } = registeredHandlers.get('kg:sync:conflict:resolve');
      await handler({
        conflict_id: 'c1',
        per_field_choices: { first_name: 'local', last_name: 'remote' },
      });
      expect(
        services.conflictResolutionService!.applyResolution
      ).toHaveBeenCalledWith('c1', {
        perFieldChoices: { first_name: 'local', last_name: 'remote' },
      });
    });

    it('returns the service result on success', async () => {
      const { handler } = registeredHandlers.get('kg:sync:conflict:resolve');
      const result = await handler({
        conflict_id: 'c1',
        per_field_choices: { first_name: 'local' },
      });
      expect(result).toEqual({
        success: true,
        data: { outcome: 'resolved', appliedFields: ['first_name'] },
      });
    });

    it('falls back to a generic message when a thrown value is not an Error', async () => {
      (
        services.conflictResolutionService!.applyResolution as any
      ).mockImplementation(() => {
        throw 'boom'; // exercising the non-Error fallback branch
      });
      const { handler } = registeredHandlers.get('kg:sync:conflict:resolve');
      const result = await handler({
        conflict_id: 'c1',
        per_field_choices: {},
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Failed to resolve sync conflict',
      });
    });

    it('surfaces the Error message when the service throws an Error', async () => {
      (
        services.conflictResolutionService!.applyResolution as any
      ).mockImplementation(() => {
        throw new Error('conflict already gone');
      });
      const { handler } = registeredHandlers.get('kg:sync:conflict:resolve');
      const result = await handler({
        conflict_id: 'c1',
        per_field_choices: {},
      });
      expect(result).toMatchObject({
        success: false,
        error: 'conflict already gone',
      });
    });
  });
});
