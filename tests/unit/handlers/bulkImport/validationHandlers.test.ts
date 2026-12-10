// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for `bulk-import:validate` and
 * `bulk-import:generate-error-report`
 * (src/electron/handlers/migrated/bulkImport/validationHandlers.ts).
 *
 * Direct-module test — the parent router test
 * (tests/unit/handlers/bulkImportHandlers.test.ts) only exercises this
 * module indirectly through the full handler registration pipeline.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerBulkImportValidationHandlers } from '../../../../src/electron/handlers/migrated/bulkImport/validationHandlers';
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

const { showSaveDialog } = vi.hoisted(() => ({
  showSaveDialog: vi.fn(),
}));

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/home/testuser'),
  },
  dialog: { showSaveDialog },
}));

vi.mock('node:fs', async () => {
  const pathMod = await import('path');
  const impl = (p: string) => pathMod.resolve(p);
  return {
    default: { realpathSync: vi.fn().mockImplementation(impl) },
    realpathSync: vi.fn().mockImplementation(impl),
  };
});

describe('validationHandlers', () => {
  let factory: IPCHandlerFactory;
  let services: BulkImportHandlerServices;
  let registeredHandlers: Map<string, any>;

  const sampleMappings = [
    { csv_column_name: 'first_name', mapped_to_field: 'first_name' },
    { csv_column_name: 'email', mapped_to_field: 'email' },
  ];

  const sessionEntity = {
    success: true,
    data: {
      id: 'session-123',
      properties: {
        filename: 'contacts.csv',
        csv_content: 'first_name,email\nJohn,john@example.com',
      },
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    ({ factory, registeredHandlers } = makeMockFactory());

    services = {
      csvParserService: {
        parseCSVContent: vi.fn(),
      },
      bulkImportService: {
        saveValidationResult: vi.fn(),
      },
      columnMappingService: {},
      validationService: {
        validateBatchContacts: vi.fn(),
        generateErrorReport: vi.fn(),
      },
      duplicateDetectionService: {},
      entityService: {
        getEntity: vi.fn(),
      },
    } as unknown as BulkImportHandlerServices;

    registerBulkImportValidationHandlers(factory, services);
  });

  it('registers its channels', () => {
    expectRegisteredChannels(factory, [
      'bulk-import:validate',
      'bulk-import:generate-error-report',
    ]);
  });

  // ==========================================================================
  // bulk-import:validate
  // ==========================================================================

  describe('bulk-import:validate', () => {
    function setupHappyPath() {
      (services.entityService.getEntity as any).mockResolvedValue(
        sessionEntity
      );
      (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
        success: true,
        data: {
          preview_rows: [{ first_name: 'John', email: 'john@example.com' }],
        },
      });
      (
        services.bulkImportService.saveValidationResult as any
      ).mockResolvedValue({
        success: true,
      });
    }

    it('happy path: validates transformed rows and returns result.data', async () => {
      setupHappyPath();
      (
        services.validationService.validateBatchContacts as any
      ).mockResolvedValue({
        success: true,
        data: { valid_count: 1, error_count: 0, errors: [], warnings: [] },
      });

      const config = registeredHandlers.get('bulk-import:validate')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
        check_duplicates: false,
      });

      expect(result).toEqual({
        success: true,
        data: {
          valid_count: 1,
          error_count: 0,
          errors: [],
          warnings: [],
          session_id: 'session-123', // injected before save
        },
      });
    });

    it('passes check_duplicates:true by default when omitted', async () => {
      setupHappyPath();
      (
        services.validationService.validateBatchContacts as any
      ).mockResolvedValue({
        success: true,
        data: { valid_count: 1, error_count: 0, errors: [], warnings: [] },
      });

      const config = registeredHandlers.get('bulk-import:validate')!;
      await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
      });

      expect(
        services.validationService.validateBatchContacts
      ).toHaveBeenCalledWith(expect.any(Array), { check_duplicates: true });
    });

    it('passes check_duplicates:false through when explicitly given', async () => {
      setupHappyPath();
      (
        services.validationService.validateBatchContacts as any
      ).mockResolvedValue({
        success: true,
        data: { valid_count: 1, error_count: 0, errors: [], warnings: [] },
      });

      const config = registeredHandlers.get('bulk-import:validate')!;
      await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
        check_duplicates: false,
      });

      expect(
        services.validationService.validateBatchContacts
      ).toHaveBeenCalledWith(expect.any(Array), { check_duplicates: false });
    });

    it('injects params.session_id into result.data before saving', async () => {
      setupHappyPath();
      (
        services.validationService.validateBatchContacts as any
      ).mockResolvedValue({
        success: true,
        data: { valid_count: 1, error_count: 0, errors: [], warnings: [] },
      });

      const config = registeredHandlers.get('bulk-import:validate')!;
      await config.handler({
        session_id: 'session-999',
        mappings: sampleMappings,
      });

      expect(
        services.bulkImportService.saveValidationResult
      ).toHaveBeenCalledWith(
        'session-999',
        expect.objectContaining({ session_id: 'session-999' })
      );
    });

    it('uses "unknown.csv" as the filename fallback via parseCsvFromSession', async () => {
      (services.entityService.getEntity as any).mockResolvedValue({
        success: true,
        data: {
          id: 'session-123',
          properties: {
            // no filename set
            csv_content: 'first_name\nJohn',
          },
        },
      });
      (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
        success: true,
        data: { preview_rows: [{ first_name: 'John' }] },
      });
      (
        services.validationService.validateBatchContacts as any
      ).mockResolvedValue({
        success: true,
        data: { valid_count: 1, error_count: 0, errors: [], warnings: [] },
      });
      (
        services.bulkImportService.saveValidationResult as any
      ).mockResolvedValue({
        success: true,
      });

      const config = registeredHandlers.get('bulk-import:validate')!;
      await config.handler({
        session_id: 'session-123',
        mappings: [
          { csv_column_name: 'first_name', mapped_to_field: 'first_name' },
        ],
      });

      expect(services.csvParserService!.parseCSVContent).toHaveBeenCalledWith(
        'first_name\nJohn',
        'unknown.csv',
        9999999
      );
    });

    it('rejects params with an empty mappings array via the real Zod schema', () => {
      const result = schemas.bulkImport.validate.safeParse({
        session_id: 'session-123',
        mappings: [],
      });
      expect(result.success).toBe(false);
    });

    it('rejects params missing session_id via the real Zod schema', () => {
      const result = schemas.bulkImport.validate.safeParse({
        session_id: '',
        mappings: sampleMappings,
      });
      expect(result.success).toBe(false);
    });

    it('returns SERVICE_UNAVAILABLE for validationService', async () => {
      services.validationService = undefined;
      const config = registeredHandlers.get('bulk-import:validate')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
      });
      expect(result).toEqual({
        success: false,
        error: 'Validation service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('returns SERVICE_UNAVAILABLE for bulkImportService', async () => {
      services.bulkImportService = undefined;
      const config = registeredHandlers.get('bulk-import:validate')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
      });
      expect(result).toEqual({
        success: false,
        error: 'Bulk Import service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('returns SERVICE_UNAVAILABLE for csvParserService', async () => {
      services.csvParserService = null;
      const config = registeredHandlers.get('bulk-import:validate')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
      });
      expect(result).toEqual({
        success: false,
        error: 'CSV Parser service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('returns SERVICE_UNAVAILABLE for entityService', async () => {
      services.entityService = undefined;
      const config = registeredHandlers.get('bulk-import:validate')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
      });
      expect(result).toEqual({
        success: false,
        error: 'Entity service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('throws "Session not found" when the session entity lookup fails', async () => {
      (services.entityService.getEntity as any).mockResolvedValue({
        success: false,
        error: 'some other upstream error',
      });
      const config = registeredHandlers.get('bulk-import:validate')!;
      await expect(
        config.handler({ session_id: 'missing', mappings: sampleMappings })
      ).rejects.toThrow('Session not found');
    });

    it('throws result.error when batch validation fails', async () => {
      (services.entityService.getEntity as any).mockResolvedValue(
        sessionEntity
      );
      (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
        success: true,
        data: { preview_rows: [{ first_name: 'John' }] },
      });
      (
        services.validationService.validateBatchContacts as any
      ).mockResolvedValue({
        success: false,
        error: 'Duplicate detection index unavailable',
      });

      const config = registeredHandlers.get('bulk-import:validate')!;
      await expect(
        config.handler({ session_id: 'session-123', mappings: sampleMappings })
      ).rejects.toThrow('Duplicate detection index unavailable');
    });
  });

  // ==========================================================================
  // bulk-import:generate-error-report
  // ==========================================================================

  describe('bulk-import:generate-error-report', () => {
    it('happy path: returns the raw service result as a passthrough (not re-wrapped)', async () => {
      const reportResult = {
        success: true,
        data: { report_path: '/home/testuser/errors.csv', error_count: 3 },
      };
      (services.validationService.generateErrorReport as any).mockResolvedValue(
        reportResult
      );

      const config = registeredHandlers.get(
        'bulk-import:generate-error-report'
      )!;
      const result = await config.handler({
        validation_result: { errors: [] },
        output_path: '/home/testuser/errors.csv',
      });

      expect(result).toEqual(reportResult);
      expect(
        services.validationService.generateErrorReport
      ).toHaveBeenCalledWith({ errors: [] }, '/home/testuser/errors.csv');
    });

    it('without output_path, writes the report where the user picks in the save dialog', async () => {
      showSaveDialog.mockResolvedValueOnce({
        canceled: false,
        filePath: '/home/testuser/Downloads/errors.csv',
      });
      const reportResult = { success: true, data: { error_count: 0 } };
      (services.validationService.generateErrorReport as any).mockResolvedValue(
        reportResult
      );

      const config = registeredHandlers.get(
        'bulk-import:generate-error-report'
      )!;
      const result = await config.handler({ validation_result: {} });

      expect(result).toEqual(reportResult);
      expect(showSaveDialog).toHaveBeenCalledWith(
        expect.objectContaining({
          defaultPath: expect.stringMatching(
            /^\/home\/testuser\/validation-errors-\d{4}-\d{2}-\d{2}\.csv$/
          ),
          filters: [{ name: 'CSV Files', extensions: ['csv'] }],
        })
      );
      expect(
        services.validationService.generateErrorReport
      ).toHaveBeenCalledWith({}, '/home/testuser/Downloads/errors.csv');
    });

    it('answers CANCELLED and writes nothing when the user cancels the save dialog', async () => {
      showSaveDialog.mockResolvedValueOnce({ canceled: true, filePath: '' });

      const config = registeredHandlers.get(
        'bulk-import:generate-error-report'
      )!;
      const result = await config.handler({ validation_result: {} });

      expect(result).toEqual({
        success: false,
        error: 'Error report cancelled by user',
        code: 'CANCELLED',
      });
      expect(
        services.validationService.generateErrorReport
      ).not.toHaveBeenCalled();
    });

    it('rejects a validation_result that is not a record via the real Zod schema', () => {
      const result = schemas.bulkImport.generateErrorReport.safeParse({
        validation_result: 'not-an-object',
      });
      expect(result.success).toBe(false);
    });

    it('rejects an output_path with traversal sequences via the real Zod schema', () => {
      const result = schemas.bulkImport.generateErrorReport.safeParse({
        validation_result: {},
        output_path: '/home/testuser/../../etc/passwd',
      });
      expect(result.success).toBe(false);
    });

    it('runs assertPathWithinHome when output_path is given, rejecting an outside-home path', async () => {
      const config = registeredHandlers.get(
        'bulk-import:generate-error-report'
      )!;
      await expect(
        config.handler({ validation_result: {}, output_path: '/etc/passwd' })
      ).rejects.toThrow('File path must be within user home directory');
    });

    it('returns SERVICE_UNAVAILABLE when validationService is missing', async () => {
      services.validationService = undefined;
      const config = registeredHandlers.get(
        'bulk-import:generate-error-report'
      )!;
      const result = await config.handler({ validation_result: {} });
      expect(result).toEqual({
        success: false,
        error: 'Validation service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('throws result.error when report generation fails', async () => {
      showSaveDialog.mockResolvedValueOnce({
        canceled: false,
        filePath: '/home/testuser/errors.csv',
      });
      (services.validationService.generateErrorReport as any).mockResolvedValue(
        {
          success: false,
          error: 'Disk full',
        }
      );
      const config = registeredHandlers.get(
        'bulk-import:generate-error-report'
      )!;
      await expect(config.handler({ validation_result: {} })).rejects.toThrow(
        'Disk full'
      );
    });
  });
});
