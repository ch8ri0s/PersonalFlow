// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for `bulk-import:upload-csv` and `bulk-import:get-preview`
 * (src/electron/handlers/migrated/bulkImport/uploadHandlers.ts).
 *
 * Direct-module test — the parent router test
 * (tests/unit/handlers/bulkImportHandlers.test.ts) only exercises this
 * module indirectly through the full handler registration pipeline.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerBulkImportUploadHandlers } from '../../../../src/electron/handlers/migrated/bulkImport/uploadHandlers';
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

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/home/testuser'),
  },
}));

const { mockStat } = vi.hoisted(() => ({
  mockStat: vi.fn().mockResolvedValue({ size: 1024 }),
}));

vi.mock('node:fs/promises', () => ({
  default: {
    readFile: vi.fn(),
    stat: mockStat,
  },
  readFile: vi.fn(),
  stat: mockStat,
}));

vi.mock('node:fs', async () => {
  const pathMod = await import('path');
  const impl = (p: string) => pathMod.resolve(p);
  return {
    default: { realpathSync: vi.fn().mockImplementation(impl) },
    realpathSync: vi.fn().mockImplementation(impl),
  };
});

describe('uploadHandlers', () => {
  let factory: IPCHandlerFactory;
  let services: BulkImportHandlerServices;
  let registeredHandlers: Map<string, any>;

  const sampleParsedData = {
    filename: 'contacts.csv',
    file_size: 250,
    total_rows: 2,
    columns: ['first_name', 'email'],
    preview_rows: [{ first_name: 'John', email: 'john@example.com' }],
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mockStat.mockResolvedValue({ size: 1024 });

    ({ factory, registeredHandlers } = makeMockFactory());

    services = {
      csvParserService: {
        parseCSVFile: vi.fn(),
        parseCSVContent: vi.fn(),
        generatePreview: vi.fn(),
      },
      bulkImportService: {
        createImportSession: vi.fn(),
      },
      columnMappingService: {},
      validationService: {},
      duplicateDetectionService: {},
      entityService: {},
    } as unknown as BulkImportHandlerServices;

    registerBulkImportUploadHandlers(factory, services);
  });

  it('registers its channels', () => {
    expectRegisteredChannels(factory, [
      'bulk-import:upload-csv',
      'bulk-import:get-preview',
    ]);
  });

  // ==========================================================================
  // bulk-import:upload-csv
  // ==========================================================================

  describe('bulk-import:upload-csv', () => {
    it('happy path: uploads from file_content and returns session_id + parse_result', async () => {
      (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
        success: true,
        data: sampleParsedData,
      });
      (services.bulkImportService.createImportSession as any).mockResolvedValue(
        { success: true, data: { id: 'session-123' } }
      );

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_content: 'first_name,email\nJohn,john@example.com',
        file_name: 'contacts.csv',
        max_preview_rows: 5,
      });

      expect(result).toEqual({
        success: true,
        data: {
          session_id: 'session-123',
          parse_result: sampleParsedData,
        },
      });
      expect(
        services.bulkImportService.createImportSession
      ).toHaveBeenCalledWith({
        filename: sampleParsedData.filename,
        file_size: sampleParsedData.file_size,
        total_rows: sampleParsedData.total_rows,
        csv_content: 'first_name,email\nJohn,john@example.com',
      });
    });

    it('rejects invalid params via the real Zod schema (max_preview_rows out of range)', () => {
      const result = schemas.bulkImport.uploadCsv.safeParse({
        file_content: 'a,b',
        max_preview_rows: 500, // exceeds max 100
      });
      expect(result.success).toBe(false);
    });

    it('rejects a file_path containing traversal sequences via the real Zod schema', () => {
      const result = schemas.bulkImport.uploadCsv.safeParse({
        file_path: '/home/testuser/../../etc/passwd',
      });
      expect(result.success).toBe(false);
    });

    it('returns SERVICE_UNAVAILABLE when csvParserService is missing', async () => {
      services.csvParserService = null;
      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_content: 'a,b',
        file_name: 'x.csv',
      });
      expect(result).toEqual({
        success: false,
        error: 'CSV Parser service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('returns SERVICE_UNAVAILABLE when bulkImportService is missing', async () => {
      services.bulkImportService = undefined;
      (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
        success: true,
        data: sampleParsedData,
      });
      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_content: 'a,b',
        file_name: 'x.csv',
      });
      expect(result).toEqual({
        success: false,
        error: 'Bulk Import service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('rejects a file_path outside the home directory (defence in depth)', async () => {
      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await expect(
        config.handler({ file_path: '/etc/passwd' })
      ).rejects.toThrow('File path must be within user home directory');
    });

    it('throws when neither file_content nor file_path is provided', async () => {
      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await expect(config.handler({})).rejects.toThrow(
        'Either file_content + file_name or file_path must be provided'
      );
    });

    it('throws parseResult.error when parsing content fails', async () => {
      (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
        success: false,
        error: 'Unclosed quote at row 2',
      });
      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await expect(
        config.handler({ file_content: 'a,b', file_name: 'x.csv' })
      ).rejects.toThrow('Unclosed quote at row 2');
    });

    it('throws when session creation fails', async () => {
      (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
        success: true,
        data: sampleParsedData,
      });
      (services.bulkImportService.createImportSession as any).mockResolvedValue(
        { success: false, error: 'DB write failed' }
      );
      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await expect(
        config.handler({ file_content: 'a,b', file_name: 'x.csv' })
      ).rejects.toThrow('DB write failed');
    });

    // ---- 10MB size gate ----

    it('throws the 10MB-cap error when file_content exceeds the limit (byte-length path)', async () => {
      const oversized = 'a'.repeat(11 * 1024 * 1024); // 11MB
      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await expect(
        config.handler({ file_content: oversized, file_name: 'huge.csv' })
      ).rejects.toThrow('bulk import is capped at 10MB');
    });

    it('throws the 10MB-cap error when file_path resolves to an oversized file (fs.stat path)', async () => {
      mockStat.mockResolvedValue({ size: 11 * 1024 * 1024 });
      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await expect(
        config.handler({ file_path: '/home/testuser/huge.csv' })
      ).rejects.toThrow('bulk import is capped at 10MB');
    });

    it('allows a file_path exactly at the 10MB boundary (not over the cap)', async () => {
      mockStat.mockResolvedValue({ size: 10 * 1024 * 1024 }); // exactly 10MB, not > cap
      const { readFile } = await import('node:fs/promises');
      (readFile as any).mockResolvedValue('a,b\n1,2');
      (services.csvParserService!.parseCSVFile as any).mockResolvedValue({
        success: true,
        data: sampleParsedData,
      });
      (services.bulkImportService.createImportSession as any).mockResolvedValue(
        { success: true, data: { id: 'session-boundary' } }
      );

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_path: '/home/testuser/exactly10mb.csv',
      });
      expect(result.success).toBe(true);
    });

    it('parses via file_path using parseCSVFile with the expected options', async () => {
      const { readFile } = await import('node:fs/promises');
      (readFile as any).mockResolvedValue('first_name,email\nJohn,john@x.com');
      (services.csvParserService!.parseCSVFile as any).mockResolvedValue({
        success: true,
        data: sampleParsedData,
      });
      (services.bulkImportService.createImportSession as any).mockResolvedValue(
        { success: true, data: { id: 'session-path' } }
      );

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await config.handler({
        file_path: '/home/testuser/contacts.csv',
        max_preview_rows: 10,
      });

      expect(services.csvParserService!.parseCSVFile).toHaveBeenCalledWith({
        file_path: '/home/testuser/contacts.csv',
        max_preview_rows: 10,
        detect_encoding: true,
        detect_delimiter: true,
      });
    });
  });

  // ==========================================================================
  // bulk-import:get-preview
  // ==========================================================================

  describe('bulk-import:get-preview', () => {
    it('happy path: returns the preview result as-is (passthrough)', async () => {
      const previewResult = {
        success: true,
        data: { rows: sampleParsedData.preview_rows, total_rows: 2 },
      };
      (services.csvParserService!.generatePreview as any).mockResolvedValue(
        previewResult
      );

      const config = registeredHandlers.get('bulk-import:get-preview')!;
      const result = await config.handler({
        file_path: '/home/testuser/contacts.csv',
        max_rows: 5,
      });

      expect(result).toEqual(previewResult);
      expect(services.csvParserService!.generatePreview).toHaveBeenCalledWith(
        '/home/testuser/contacts.csv',
        5
      );
    });

    it('rejects params missing the required file_path via the real Zod schema', () => {
      const result = schemas.bulkImport.getPreview.safeParse({ max_rows: 5 });
      expect(result.success).toBe(false);
    });

    it('rejects path traversal via the real Zod schema', () => {
      const result = schemas.bulkImport.getPreview.safeParse({
        file_path: '/home/testuser/../../etc/shadow',
      });
      expect(result.success).toBe(false);
    });

    it('rejects an outside-home file_path even when csvParserService is missing (assertPathWithinHome runs first)', async () => {
      services.csvParserService = null;
      const config = registeredHandlers.get('bulk-import:get-preview')!;
      await expect(
        config.handler({ file_path: '/etc/shadow' })
      ).rejects.toThrow('File path must be within user home directory');
    });

    it('returns SERVICE_UNAVAILABLE when csvParserService is missing (path is within home)', async () => {
      services.csvParserService = null;
      const config = registeredHandlers.get('bulk-import:get-preview')!;
      const result = await config.handler({
        file_path: '/home/testuser/contacts.csv',
      });
      expect(result).toEqual({
        success: false,
        error: 'CSV Parser service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('throws when preview generation fails', async () => {
      (services.csvParserService!.generatePreview as any).mockResolvedValue({
        success: false,
        error: 'File is not valid UTF-8',
      });
      const config = registeredHandlers.get('bulk-import:get-preview')!;
      await expect(
        config.handler({ file_path: '/home/testuser/contacts.csv' })
      ).rejects.toThrow('File is not valid UTF-8');
    });

    it('defaults max_rows to 5 when omitted', async () => {
      (services.csvParserService!.generatePreview as any).mockResolvedValue({
        success: true,
        data: { rows: [], total_rows: 0 },
      });
      const config = registeredHandlers.get('bulk-import:get-preview')!;
      await config.handler({ file_path: '/home/testuser/contacts.csv' });

      expect(services.csvParserService!.generatePreview).toHaveBeenCalledWith(
        '/home/testuser/contacts.csv',
        5
      );
    });
  });
});
