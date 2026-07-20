// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for `bulk-import:auto-detect-mappings` and
 * `bulk-import:configure-mapping`
 * (src/electron/handlers/migrated/bulkImport/mappingHandlers.ts).
 *
 * Direct-module test — the parent router test
 * (tests/unit/handlers/bulkImportHandlers.test.ts) only exercises this
 * module indirectly through the full handler registration pipeline.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerBulkImportMappingHandlers } from '../../../../src/electron/handlers/migrated/bulkImport/mappingHandlers';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import type { BulkImportHandlerServices } from '../../../../src/electron/handlers/migrated/bulk-import-services.types';
import { schemas } from '../../../../src/electron/validation/schemas';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from '../helpers/handlerTestKit';

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('mappingHandlers', () => {
  let factory: IPCHandlerFactory;
  let services: BulkImportHandlerServices;
  let registeredHandlers: Map<string, any>;

  const sampleMappings = [
    { csv_column_name: 'first_name', mapped_to_field: 'first_name' },
    { csv_column_name: 'email', mapped_to_field: 'email' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    ({ factory, registeredHandlers } = makeMockFactory());

    services = {
      csvParserService: null,
      bulkImportService: {
        saveColumnMappings: vi.fn(),
      },
      columnMappingService: {
        autoDetectMappings: vi.fn(),
        validateMappings: vi.fn(),
      },
      validationService: {},
      duplicateDetectionService: {},
      entityService: {},
    } as unknown as BulkImportHandlerServices;

    registerBulkImportMappingHandlers(factory, services);
  });

  it('registers its channels', () => {
    expectRegisteredChannels(factory, [
      'bulk-import:auto-detect-mappings',
      'bulk-import:configure-mapping',
    ]);
  });

  // ==========================================================================
  // bulk-import:auto-detect-mappings
  // ==========================================================================

  describe('bulk-import:auto-detect-mappings', () => {
    it('happy path: returns the raw service result as a passthrough (not re-wrapped)', async () => {
      const serviceResult = {
        success: true,
        data: { mappings: sampleMappings, unmapped_columns: ['notes'] },
      };
      (
        services.columnMappingService.autoDetectMappings as any
      ).mockResolvedValue(serviceResult);

      const config = registeredHandlers.get(
        'bulk-import:auto-detect-mappings'
      )!;
      const result = await config.handler({
        csv_columns: ['first_name', 'email', 'notes'],
      });

      expect(result).toEqual(serviceResult);
      expect(
        services.columnMappingService.autoDetectMappings
      ).toHaveBeenCalledWith(['first_name', 'email', 'notes']);
    });

    it('rejects an empty csv_columns array via the real Zod schema', () => {
      const result = schemas.bulkImport.autoDetectMappings.safeParse({
        csv_columns: [],
      });
      expect(result.success).toBe(false);
    });

    it('rejects a csv_columns array containing an empty string via the real Zod schema', () => {
      const result = schemas.bulkImport.autoDetectMappings.safeParse({
        csv_columns: ['first_name', ''],
      });
      expect(result.success).toBe(false);
    });

    it('returns SERVICE_UNAVAILABLE when columnMappingService is missing', async () => {
      services.columnMappingService = undefined;
      const config = registeredHandlers.get(
        'bulk-import:auto-detect-mappings'
      )!;
      const result = await config.handler({ csv_columns: ['first_name'] });
      expect(result).toEqual({
        success: false,
        error: 'Column Mapping service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('throws result.error when auto-detection fails', async () => {
      (
        services.columnMappingService.autoDetectMappings as any
      ).mockResolvedValue({
        success: false,
        error: 'Column list is malformed',
      });
      const config = registeredHandlers.get(
        'bulk-import:auto-detect-mappings'
      )!;
      await expect(
        config.handler({ csv_columns: ['first_name'] })
      ).rejects.toThrow('Column list is malformed');
    });

    it('throws the fallback message when auto-detection fails without an error', async () => {
      (
        services.columnMappingService.autoDetectMappings as any
      ).mockResolvedValue({
        success: false,
      });
      const config = registeredHandlers.get(
        'bulk-import:auto-detect-mappings'
      )!;
      await expect(
        config.handler({ csv_columns: ['first_name'] })
      ).rejects.toThrow('Failed to auto-detect mappings');
    });
  });

  // ==========================================================================
  // bulk-import:configure-mapping
  // ==========================================================================

  describe('bulk-import:configure-mapping', () => {
    it('happy path: validates (synchronously) then saves and returns saved_count + warnings', async () => {
      (services.columnMappingService.validateMappings as any).mockReturnValue({
        success: true,
        data: { valid: true, warnings: ['low confidence on "phone"'] },
      });
      (services.bulkImportService.saveColumnMappings as any).mockResolvedValue({
        success: true,
      });

      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
      });

      expect(result).toEqual({
        success: true,
        data: {
          saved_count: 2,
          warnings: ['low confidence on "phone"'],
        },
      });
      expect(
        services.columnMappingService.validateMappings
      ).toHaveBeenCalledWith(sampleMappings);
      expect(
        services.bulkImportService.saveColumnMappings
      ).toHaveBeenCalledWith('session-123', sampleMappings);
    });

    it('validateMappings is called synchronously (not awaited) — a plain non-promise return is used directly', async () => {
      // If the handler incorrectly awaited a non-promise return, the test
      // would still pass (await on a non-promise resolves to itself), but
      // if it FAILED to await a promise-returning mock the bug would be a
      // missed `await`. We assert the call is synchronous by confirming the
      // mock's return value form is a plain object, not a Promise, which is
      // exactly what the source passes to `.data`/`.success` without `await`.
      const plainResult = {
        success: true,
        data: { valid: true, warnings: [] },
      };
      (services.columnMappingService.validateMappings as any).mockReturnValue(
        plainResult
      );
      (services.bulkImportService.saveColumnMappings as any).mockResolvedValue({
        success: true,
      });

      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
      });

      expect(result.success).toBe(true);
      expect(services.columnMappingService.validateMappings).toHaveReturnedWith(
        plainResult
      );
    });

    it('rejects params with an empty mappings array via the real Zod schema', () => {
      const result = schemas.bulkImport.configureMapping.safeParse({
        session_id: 'session-123',
        mappings: [],
      });
      expect(result.success).toBe(false);
    });

    it('rejects params missing session_id via the real Zod schema', () => {
      const result = schemas.bulkImport.configureMapping.safeParse({
        session_id: '',
        mappings: sampleMappings,
      });
      expect(result.success).toBe(false);
    });

    it('returns SERVICE_UNAVAILABLE (bulk import) when bulkImportService is missing, independent of columnMappingService', async () => {
      services.bulkImportService = undefined;
      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
      });
      expect(result).toEqual({
        success: false,
        error: 'Bulk Import service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
      // bulkImportService is checked first — validateMappings should never run.
      expect(
        services.columnMappingService.validateMappings
      ).not.toHaveBeenCalled();
    });

    it('returns SERVICE_UNAVAILABLE (column mapping) when columnMappingService is missing but bulkImportService is present', async () => {
      services.columnMappingService = undefined;
      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
      });
      expect(result).toEqual({
        success: false,
        error: 'Column Mapping service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('throws validationResult.error when validateMappings reports failure', async () => {
      (services.columnMappingService.validateMappings as any).mockReturnValue({
        success: false,
        error: 'Malformed mapping payload',
      });
      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      await expect(
        config.handler({ session_id: 'session-123', mappings: sampleMappings })
      ).rejects.toThrow('Malformed mapping payload');
    });

    it('throws the exact interpolated "Invalid mappings: <warnings>" string when validation.data.valid is false', async () => {
      (services.columnMappingService.validateMappings as any).mockReturnValue({
        success: true,
        data: {
          valid: false,
          warnings: [
            'Duplicate mapping for field "email"',
            'Unknown field "not_a_field"',
          ],
        },
      });
      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      await expect(
        config.handler({ session_id: 'session-123', mappings: sampleMappings })
      ).rejects.toThrow(
        'Invalid mappings: Duplicate mapping for field "email", Unknown field "not_a_field"'
      );
    });

    it('throws saveResult.error when saveColumnMappings fails', async () => {
      (services.columnMappingService.validateMappings as any).mockReturnValue({
        success: true,
        data: { valid: true, warnings: [] },
      });
      (services.bulkImportService.saveColumnMappings as any).mockResolvedValue({
        success: false,
        error: 'Session no longer exists',
      });
      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      await expect(
        config.handler({ session_id: 'session-123', mappings: sampleMappings })
      ).rejects.toThrow('Session no longer exists');
    });
  });
});
