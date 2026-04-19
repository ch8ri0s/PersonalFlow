/**
 * Bulk Import IPC Handlers Unit Tests
 *
 * Comprehensive tests for CSV/bulk import operations including:
 * - File upload and parsing
 * - Column mapping
 * - Data validation
 * - Import execution
 * - Import history
 * - Duplicate detection
 *
 * Feature: 001-csv-bulk-import
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { registerBulkImportHandlers } from '../../../src/electron/handlers/migrated/bulkImportHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

// Mock dependencies
vi.mock('../../../src/electron/validation/schemas', () => ({
  schemas: {
    bulkImport: {
      uploadCsv: {},
      getPreview: {},
      autoDetectMappings: {},
      configureMapping: {},
      validate: {},
      generateErrorReport: {},
      execute: {},
      getProgress: {},
      getHistory: {},
      getSession: {},
      detectDuplicates: {},
    },
  },
}));

vi.mock('../../../src/utils/logger', () => ({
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

// Story 10.1 post-review C3: `bulk-import:upload-csv` now calls
// fs.stat() to enforce a 10MB file size gate when given a file_path.
// Default to a tiny size so the gate passes for existing tests that
// don't care about the limit. vi.hoisted is required because vi.mock
// factories are hoisted above top-level const declarations.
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

describe('Bulk Import IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  // Sample CSV data for testing
  const sampleCSVContent = `first_name,last_name,email,phone,company
John,Doe,john@example.com,555-0001,Acme Corp
Jane,Smith,jane@example.com,555-0002,Tech Inc
Bob,Johnson,bob@example.com,555-0003,
Alice,Williams,alice@example.com,,Widget Co`;

  const sampleParsedData = {
    filename: 'contacts.csv',
    file_size: 250,
    total_rows: 4,
    detected_delimiter: ',',
    detected_encoding: 'UTF-8',
    columns: ['first_name', 'last_name', 'email', 'phone', 'company'],
    preview_rows: [
      {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '555-0001',
        company: 'Acme Corp',
      },
      {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        phone: '555-0002',
        company: 'Tech Inc',
      },
    ],
  };

  const sampleColumnMappings = [
    {
      csv_column_name: 'first_name',
      mapped_to_field: 'first_name',
      confidence: 100,
    },
    {
      csv_column_name: 'last_name',
      mapped_to_field: 'last_name',
      confidence: 100,
    },
    { csv_column_name: 'email', mapped_to_field: 'email', confidence: 100 },
    { csv_column_name: 'phone', mapped_to_field: 'phone', confidence: 95 },
    { csv_column_name: 'company', mapped_to_field: 'company', confidence: 100 },
  ];

  beforeEach(() => {
    vi.clearAllMocks();

    // Track registered handlers via factory mock
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    // Create comprehensive mock services
    mockServices = {
      csvParserService: {
        parseCSVFile: vi.fn(),
        parseCSVContent: vi.fn(),
        generatePreview: vi.fn(),
        detectEncoding: vi.fn(),
        detectDelimiter: vi.fn(),
      },
      columnMappingService: {
        autoDetectMappings: vi.fn(),
        validateMappings: vi.fn(),
        fuzzyMatch: vi.fn(),
      },
      bulkImportService: {
        createImportSession: vi.fn(),
        saveColumnMappings: vi.fn(),
        saveValidationResult: vi.fn(),
        bulkImport: vi.fn(),
        getImportHistory: vi.fn(),
      },
      validationService: {
        validateBatchContacts: vi.fn(),
        generateErrorReport: vi.fn(),
      },
      duplicateDetectionService: {
        batchDetectDuplicates: vi.fn(),
      },
      entityService: {
        getEntity: vi.fn(),
        createEntity: vi.fn(),
        updateEntity: vi.fn(),
      },
    } as any;

    // Register handlers
    registerBulkImportHandlers(factory, mockServices);
  });

  afterEach(() => {
    registeredHandlers.clear();
  });

  // ============================================================================
  // Handler Registration Tests
  // ============================================================================

  describe('Handler Registration', () => {
    it('should register all bulk import handlers', () => {
      expect(factory.register).toHaveBeenCalled();

      // Verify all expected handlers are registered
      expect(registeredHandlers.has('bulk-import:upload-csv')).toBe(true);
      expect(registeredHandlers.has('bulk-import:get-preview')).toBe(true);
      expect(registeredHandlers.has('bulk-import:auto-detect-mappings')).toBe(
        true
      );
      expect(registeredHandlers.has('bulk-import:configure-mapping')).toBe(
        true
      );
      expect(registeredHandlers.has('bulk-import:validate')).toBe(true);
      expect(registeredHandlers.has('bulk-import:generate-error-report')).toBe(
        true
      );
      expect(registeredHandlers.has('bulk-import:execute')).toBe(true);
      expect(registeredHandlers.has('bulk-import:get-progress')).toBe(true);
      expect(registeredHandlers.has('bulk-import:get-history')).toBe(true);
      expect(registeredHandlers.has('bulk-import:get-session')).toBe(true);
      expect(registeredHandlers.has('bulk-import:detect-duplicates')).toBe(
        true
      );
    });

    it('should register exactly 12 handlers', () => {
      // 11 original + bulk-import:cancel-import (Story 10.1 W3)
      expect(factory.register).toHaveBeenCalledTimes(12);
    });
  });

  // ============================================================================
  // CSV Upload and Parsing Tests (T026-T029)
  // ============================================================================

  describe('bulk-import:upload-csv Handler', () => {
    it('should upload and parse CSV from file content', async () => {
      const mockSession = {
        success: true,
        data: {
          id: 'session-123',
          type: 'ImportSession',
          properties: {
            filename: 'contacts.csv',
            file_size: 250,
            total_rows: 4,
          },
        },
      };

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: sampleParsedData,
        });

      mockServices.bulkImportService.createImportSession = vi
        .fn()
        .mockResolvedValue(mockSession);

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_content: sampleCSVContent,
        file_name: 'contacts.csv',
        max_preview_rows: 5,
      });

      expect(result.success).toBe(true);
      expect(result.data.session_id).toBe('session-123');
      expect(result.data.parse_result).toEqual(sampleParsedData);

      expect(
        mockServices.csvParserService.parseCSVContent
      ).toHaveBeenCalledWith(sampleCSVContent, 'contacts.csv', 5);

      expect(
        mockServices.bulkImportService.createImportSession
      ).toHaveBeenCalledWith({
        filename: 'contacts.csv',
        file_size: 250,
        total_rows: 4,
        csv_content: sampleCSVContent,
      });
    });

    it('should upload and parse CSV from file path', async () => {
      const { readFile } = await import('node:fs/promises');

      (readFile as any).mockResolvedValue(sampleCSVContent);

      mockServices.csvParserService.parseCSVFile = vi.fn().mockResolvedValue({
        success: true,
        data: sampleParsedData,
      });

      mockServices.bulkImportService.createImportSession = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { id: 'session-456' },
        });

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_path: '/home/testuser/Documents/contacts.csv',
        max_preview_rows: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data.session_id).toBe('session-456');

      expect(mockServices.csvParserService.parseCSVFile).toHaveBeenCalledWith({
        file_path: '/home/testuser/Documents/contacts.csv',
        max_preview_rows: 10,
        detect_encoding: true,
        detect_delimiter: true,
      });
    });

    it('should throw error when neither file_content nor file_path provided', async () => {
      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await expect(
        config.handler({
          max_preview_rows: 5,
        })
      ).rejects.toThrow('file_content');
    });

    it('should throw error when CSV parsing fails', async () => {
      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Invalid CSV format',
        });

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await expect(
        config.handler({
          file_content: 'invalid csv',
          file_name: 'bad.csv',
        })
      ).rejects.toThrow('Invalid CSV format');
    });

    it('should throw error when CSV parser service not available', async () => {
      mockServices.csvParserService = undefined;

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_content: sampleCSVContent,
        file_name: 'contacts.csv',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'CSV Parser service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should throw error when bulk import service not available', async () => {
      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: sampleParsedData,
        });

      mockServices.bulkImportService = undefined;

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_content: sampleCSVContent,
        file_name: 'contacts.csv',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Bulk Import service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should use default max_preview_rows when not provided', async () => {
      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: sampleParsedData,
        });

      mockServices.bulkImportService.createImportSession = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { id: 'session-789' },
        });

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await config.handler({
        file_content: sampleCSVContent,
        file_name: 'contacts.csv',
      });

      expect(
        mockServices.csvParserService.parseCSVContent
      ).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        5 // Default value
      );
    });

    it('should handle large CSV files efficiently', async () => {
      const largeCsvContent = Array.from(
        { length: 1000 },
        (_, i) =>
          `User${i},user${i}@example.com,555-${String(i).padStart(4, '0')}`
      ).join('\n');

      const largeFileData = {
        filename: 'large-contacts.csv',
        file_size: largeCsvContent.length,
        total_rows: 1000,
        detected_delimiter: ',',
        detected_encoding: 'UTF-8',
        columns: ['name', 'email', 'phone'],
        preview_rows: [], // Preview only
      };

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: largeFileData,
        });

      mockServices.bulkImportService.createImportSession = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { id: 'session-large' },
        });

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_content: largeCsvContent,
        file_name: 'large-contacts.csv',
      });

      expect(result.success).toBe(true);
      expect(result.data.parse_result.total_rows).toBe(1000);
    });
  });

  describe('bulk-import:get-preview Handler', () => {
    it('should generate CSV preview successfully', async () => {
      mockServices.csvParserService.generatePreview = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            rows: sampleParsedData.preview_rows,
            total_rows: 4,
          },
        });

      const config = registeredHandlers.get('bulk-import:get-preview')!;
      const result = await config.handler({
        file_path: '/home/testuser/Documents/contacts.csv',
        max_rows: 5,
      });

      expect(result.success).toBe(true);
      expect(result.data.rows).toHaveLength(2);

      expect(
        mockServices.csvParserService.generatePreview
      ).toHaveBeenCalledWith('/home/testuser/Documents/contacts.csv', 5);
    });

    it('should use default max_rows when not provided', async () => {
      mockServices.csvParserService.generatePreview = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { rows: [], total_rows: 0 },
        });

      const config = registeredHandlers.get('bulk-import:get-preview')!;
      await config.handler({
        file_path: '/home/testuser/Documents/contacts.csv',
      });

      expect(
        mockServices.csvParserService.generatePreview
      ).toHaveBeenCalledWith(
        expect.any(String),
        5 // Default value
      );
    });

    it('should throw error when preview generation fails', async () => {
      mockServices.csvParserService.generatePreview = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'File not found',
        });

      const config = registeredHandlers.get('bulk-import:get-preview')!;
      await expect(
        config.handler({
          file_path: '/home/testuser/nonexistent/file.csv',
        })
      ).rejects.toThrow('File not found');
    });

    it('should throw error when CSV parser service not available', async () => {
      mockServices.csvParserService = undefined;

      const config = registeredHandlers.get('bulk-import:get-preview')!;
      const result = await config.handler({
        file_path: '/home/testuser/Documents/contacts.csv',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'CSV Parser service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  // ============================================================================
  // Path Traversal Security Tests (SEC-IPC-002)
  // ============================================================================

  describe('Path Traversal Protection', () => {
    it('should reject file_path outside home directory in upload-csv', async () => {
      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await expect(
        config.handler({
          file_path: '/etc/passwd',
        })
      ).rejects.toThrow('File path must be within user home directory');
    });

    it('should reject file_path outside home directory in get-preview', async () => {
      const config = registeredHandlers.get('bulk-import:get-preview')!;
      await expect(
        config.handler({
          file_path: '/etc/shadow',
        })
      ).rejects.toThrow('File path must be within user home directory');
    });

    it('should reject path traversal attempts in upload-csv', async () => {
      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await expect(
        config.handler({
          file_path: '/home/testuser/../../../etc/passwd',
        })
      ).rejects.toThrow('File path must be within user home directory');
    });

    it('should reject path traversal attempts in get-preview', async () => {
      const config = registeredHandlers.get('bulk-import:get-preview')!;
      await expect(
        config.handler({
          file_path: '/home/testuser/Documents/../../.ssh/id_rsa',
        })
      ).rejects.toThrow('File path must be within user home directory');
    });

    it('should allow file_path within home directory', async () => {
      mockServices.csvParserService.generatePreview = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { rows: [], total_rows: 0 },
        });

      const config = registeredHandlers.get('bulk-import:get-preview')!;
      const result = await config.handler({
        file_path: '/home/testuser/Downloads/contacts.csv',
      });

      expect(result.success).toBe(true);
    });
  });

  // ============================================================================
  // Column Mapping Tests (T047-T048)
  // ============================================================================

  describe('bulk-import:auto-detect-mappings Handler', () => {
    it('should auto-detect column mappings successfully', async () => {
      mockServices.columnMappingService.autoDetectMappings = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            mappings: sampleColumnMappings,
            unmapped_columns: [],
          },
        });

      const config = registeredHandlers.get(
        'bulk-import:auto-detect-mappings'
      )!;
      const result = await config.handler({
        csv_columns: ['first_name', 'last_name', 'email', 'phone', 'company'],
      });

      expect(result.success).toBe(true);
      expect(result.data.mappings).toHaveLength(5);
      expect(result.data.mappings[0].csv_column_name).toBe('first_name');
      expect(result.data.mappings[0].mapped_to_field).toBe('first_name');

      expect(
        mockServices.columnMappingService.autoDetectMappings
      ).toHaveBeenCalledWith([
        'first_name',
        'last_name',
        'email',
        'phone',
        'company',
      ]);
    });

    it('should handle unmapped columns', async () => {
      mockServices.columnMappingService.autoDetectMappings = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            mappings: [
              {
                csv_column_name: 'name',
                mapped_to_field: 'first_name',
                confidence: 80,
              },
            ],
            unmapped_columns: ['unknown_column', 'custom_field'],
          },
        });

      const config = registeredHandlers.get(
        'bulk-import:auto-detect-mappings'
      )!;
      const result = await config.handler({
        csv_columns: ['name', 'unknown_column', 'custom_field'],
      });

      expect(result.success).toBe(true);
      expect(result.data.unmapped_columns).toHaveLength(2);
      expect(result.data.unmapped_columns).toContain('unknown_column');
    });

    it('should throw error when auto-detection fails', async () => {
      mockServices.columnMappingService.autoDetectMappings = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Invalid columns provided',
        });

      const config = registeredHandlers.get(
        'bulk-import:auto-detect-mappings'
      )!;
      await expect(
        config.handler({
          csv_columns: [],
        })
      ).rejects.toThrow('Invalid columns');
    });

    it('should throw error when column mapping service not available', async () => {
      mockServices.columnMappingService = undefined;

      const config = registeredHandlers.get(
        'bulk-import:auto-detect-mappings'
      )!;
      const result = await config.handler({
        csv_columns: ['first_name'],
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Column Mapping service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('bulk-import:configure-mapping Handler', () => {
    it('should save valid column mappings', async () => {
      mockServices.columnMappingService.validateMappings = vi
        .fn()
        .mockReturnValue({
          success: true,
          data: {
            valid: true,
            warnings: [],
          },
        });

      mockServices.bulkImportService.saveColumnMappings = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { saved: true },
        });

      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleColumnMappings,
      });

      expect(result.success).toBe(true);
      expect(result.data.saved_count).toBe(5);

      expect(
        mockServices.columnMappingService.validateMappings
      ).toHaveBeenCalledWith(sampleColumnMappings);

      expect(
        mockServices.bulkImportService.saveColumnMappings
      ).toHaveBeenCalledWith('session-123', sampleColumnMappings);
    });

    it('should return warnings with valid mappings', async () => {
      mockServices.columnMappingService.validateMappings = vi
        .fn()
        .mockReturnValue({
          success: true,
          data: {
            valid: true,
            warnings: ['Column "phone" has low confidence (60%)'],
          },
        });

      mockServices.bulkImportService.saveColumnMappings = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { saved: true },
        });

      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleColumnMappings,
      });

      expect(result.success).toBe(true);
      expect(result.data.warnings).toHaveLength(1);
      expect(result.data.warnings[0]).toContain('low confidence');
    });

    it('should reject invalid mappings', async () => {
      mockServices.columnMappingService.validateMappings = vi
        .fn()
        .mockReturnValue({
          success: true,
          data: {
            valid: false,
            warnings: ['Duplicate mapping for field "email"'],
          },
        });

      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      await expect(
        config.handler({
          mappings: [
            {
              csv_column_name: 'email1',
              mapped_to_field: 'email',
              confidence: 100,
            },
            {
              csv_column_name: 'email2',
              mapped_to_field: 'email',
              confidence: 100,
            },
          ],
        })
      ).rejects.toThrow('Invalid mappings');
    });

    it('should throw error when validation fails', async () => {
      mockServices.columnMappingService.validateMappings = vi
        .fn()
        .mockReturnValue({
          success: false,
          error: 'Validation error',
        });

      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      await expect(
        config.handler({
          mappings: sampleColumnMappings,
        })
      ).rejects.toThrow('Validation error');
    });

    it('should throw error when bulk import service not available', async () => {
      mockServices.bulkImportService = undefined;

      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleColumnMappings,
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Bulk Import service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should throw error when column mapping service not available', async () => {
      mockServices.columnMappingService = undefined;

      const config = registeredHandlers.get('bulk-import:configure-mapping')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleColumnMappings,
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Column Mapping service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  // ============================================================================
  // Data Validation Tests (T070-T071)
  // ============================================================================

  describe('bulk-import:validate Handler', () => {
    const mockSession = {
      success: true,
      data: {
        id: 'session-123',
        type: 'ImportSession',
        properties: {
          filename: 'contacts.csv',
          csv_content: sampleCSVContent,
          total_rows: 4,
        },
      },
    };

    it('should validate CSV data successfully', async () => {
      mockServices.entityService.getEntity = vi
        .fn()
        .mockResolvedValue(mockSession);

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            ...sampleParsedData,
            preview_rows: [
              {
                first_name: 'John',
                last_name: 'Doe',
                email: 'john@example.com',
                phone: '555-0001',
                company: 'Acme Corp',
              },
              {
                first_name: 'Jane',
                last_name: 'Smith',
                email: 'jane@example.com',
                phone: '555-0002',
                company: 'Tech Inc',
              },
            ],
          },
        });

      mockServices.validationService.validateBatchContacts = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            valid_count: 2,
            error_count: 0,
            warnings: [],
            errors: [],
          },
        });

      mockServices.bulkImportService.saveValidationResult = vi
        .fn()
        .mockResolvedValue({ success: true });

      const config = registeredHandlers.get('bulk-import:validate')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleColumnMappings,
        check_duplicates: true,
      });

      expect(result.success).toBe(true);
      expect(result.data.valid_count).toBe(2);
      expect(result.data.error_count).toBe(0);

      expect(mockServices.entityService.getEntity).toHaveBeenCalledWith(
        'session-123'
      );
      expect(
        mockServices.validationService.validateBatchContacts
      ).toHaveBeenCalled();
      expect(
        mockServices.bulkImportService.saveValidationResult
      ).toHaveBeenCalled();
    });

    it('should detect validation errors', async () => {
      mockServices.entityService.getEntity = vi
        .fn()
        .mockResolvedValue(mockSession);

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            ...sampleParsedData,
            preview_rows: [
              { first_name: 'John', last_name: 'Doe', email: 'invalid-email' },
            ],
          },
        });

      mockServices.validationService.validateBatchContacts = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            valid_count: 0,
            error_count: 1,
            warnings: [],
            errors: [
              { row: 0, field: 'email', message: 'Invalid email format' },
            ],
          },
        });

      mockServices.bulkImportService.saveValidationResult = vi
        .fn()
        .mockResolvedValue({ success: true });

      const config = registeredHandlers.get('bulk-import:validate')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleColumnMappings,
        check_duplicates: false,
      });

      expect(result.success).toBe(true);
      expect(result.data.error_count).toBe(1);
      expect(result.data.errors[0].field).toBe('email');
    });

    it('should throw error when session not found', async () => {
      mockServices.entityService.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });

      const config = registeredHandlers.get('bulk-import:validate')!;
      await expect(
        config.handler({
          mappings: sampleColumnMappings,
        })
      ).rejects.toThrow('Session not found');
    });

    it('should throw error when CSV content is missing', async () => {
      mockServices.entityService.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'session-123',
          type: 'ImportSession',
          properties: {
            filename: 'contacts.csv',
            csv_content: undefined, // Missing content
          },
        },
      });

      const config = registeredHandlers.get('bulk-import:validate')!;
      await expect(
        config.handler({
          mappings: sampleColumnMappings,
        })
      ).rejects.toThrow('CSV content not found');
    });

    it('should handle CSV re-parsing failure', async () => {
      mockServices.entityService.getEntity = vi
        .fn()
        .mockResolvedValue(mockSession);

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Parse error',
        });

      const config = registeredHandlers.get('bulk-import:validate')!;
      await expect(
        config.handler({
          session_id: 'session-123',
          mappings: sampleColumnMappings,
        })
      ).rejects.toThrow('Parse error');
    });

    it('should apply column mappings to transform data', async () => {
      mockServices.entityService.getEntity = vi
        .fn()
        .mockResolvedValue(mockSession);

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            ...sampleParsedData,
            preview_rows: [
              {
                first_name: 'John',
                last_name: 'Doe',
                email: 'john@example.com',
              },
            ],
          },
        });

      let capturedData: any;
      mockServices.validationService.validateBatchContacts = vi
        .fn()
        .mockImplementation((data: any) => {
          capturedData = data;
          return {
            success: true,
            data: { valid_count: 1, error_count: 0, warnings: [], errors: [] },
          };
        });

      mockServices.bulkImportService.saveValidationResult = vi
        .fn()
        .mockResolvedValue({ success: true });

      const config = registeredHandlers.get('bulk-import:validate')!;
      await config.handler({
        session_id: 'session-123',
        mappings: [
          {
            csv_column_name: 'first_name',
            mapped_to_field: 'first_name',
            confidence: 100,
          },
          {
            csv_column_name: 'last_name',
            mapped_to_field: 'last_name',
            confidence: 100,
          },
          {
            csv_column_name: 'email',
            mapped_to_field: 'email',
            confidence: 100,
          },
        ],
      });

      expect(capturedData).toBeDefined();
      expect(capturedData[0]).toHaveProperty('first_name', 'John');
      expect(capturedData[0]).toHaveProperty('last_name', 'Doe');
      expect(capturedData[0]).toHaveProperty('email', 'john@example.com');
    });

    it('should skip rows with no mapped data', async () => {
      mockServices.entityService.getEntity = vi
        .fn()
        .mockResolvedValue(mockSession);

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            ...sampleParsedData,
            preview_rows: [
              { first_name: 'John', last_name: 'Doe' },
              { first_name: '', last_name: '' }, // Empty row
              { first_name: 'Jane', last_name: 'Smith' },
            ],
          },
        });

      let capturedData: any;
      mockServices.validationService.validateBatchContacts = vi
        .fn()
        .mockImplementation((data: any) => {
          capturedData = data;
          return {
            success: true,
            data: { valid_count: 2, error_count: 0, warnings: [], errors: [] },
          };
        });

      mockServices.bulkImportService.saveValidationResult = vi
        .fn()
        .mockResolvedValue({ success: true });

      const config = registeredHandlers.get('bulk-import:validate')!;
      await config.handler({
        session_id: 'session-123',
        mappings: sampleColumnMappings,
      });

      // Should only have 2 contacts (empty row skipped)
      expect(capturedData).toHaveLength(2);
    });
  });

  describe('bulk-import:generate-error-report Handler', () => {
    it('should generate error report successfully', async () => {
      mockServices.validationService.generateErrorReport = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            report_path: '/home/testuser/errors-report.csv',
            error_count: 5,
          },
        });

      const validationResult = {
        valid_count: 95,
        error_count: 5,
        errors: [
          { row: 10, field: 'email', message: 'Invalid email' },
          { row: 25, field: 'phone', message: 'Invalid phone' },
        ],
        warnings: [],
      };

      const config = registeredHandlers.get(
        'bulk-import:generate-error-report'
      )!;
      const result = await config.handler({
        validation_result: validationResult,
        output_path: '/home/testuser/errors-report.csv',
      });

      expect(result.success).toBe(true);
      expect(result.data.report_path).toBe('/home/testuser/errors-report.csv');
      expect(result.data.error_count).toBe(5);

      expect(
        mockServices.validationService.generateErrorReport
      ).toHaveBeenCalledWith(
        validationResult,
        '/home/testuser/errors-report.csv'
      );
    });

    it('should throw error when report generation fails', async () => {
      mockServices.validationService.generateErrorReport = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Failed to write file',
        });

      const config = registeredHandlers.get(
        'bulk-import:generate-error-report'
      )!;
      await expect(
        config.handler({
          validation_result: { errors: [] },
          output_path: '/home/testuser/invalid-report.csv',
        })
      ).rejects.toThrow('Failed to write file');
    });

    it('should throw error when validation service not available', async () => {
      mockServices.validationService = undefined;

      const config = registeredHandlers.get(
        'bulk-import:generate-error-report'
      )!;
      const result = await config.handler({
        validation_result: { errors: [] },
        output_path: '/home/testuser/report.csv',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Validation service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  // ============================================================================
  // Import Execution Tests (T096-T097)
  // ============================================================================

  describe('bulk-import:execute Handler', () => {
    const mockSession = {
      success: true,
      data: {
        id: 'session-123',
        type: 'ImportSession',
        properties: {
          filename: 'contacts.csv',
          csv_content: sampleCSVContent,
          total_rows: 4,
        },
      },
    };

    it('should execute import successfully', async () => {
      mockServices.entityService.getEntity = vi
        .fn()
        .mockResolvedValue(mockSession);

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            ...sampleParsedData,
            preview_rows: [
              {
                first_name: 'John',
                last_name: 'Doe',
                email: 'john@example.com',
              },
              {
                first_name: 'Jane',
                last_name: 'Smith',
                email: 'jane@example.com',
              },
            ],
          },
        });

      mockServices.bulkImportService.bulkImport = vi.fn().mockResolvedValue({
        success: true,
        data: {
          total_processed: 2,
          successful: 2,
          failed: 0,
          created: [{ id: 'contact-1' }, { id: 'contact-2' }],
          errors: [],
        },
      });

      const config = registeredHandlers.get('bulk-import:execute')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleColumnMappings,
        import_options: {
          batch_size: 100,
          duplicate_handling: 'skip',
          create_companies: true,
          user_id: 'user-123',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.total_processed).toBe(2);
      expect(result.data.successful).toBe(2);
      expect(result.data.session_id).toBe('session-123');

      expect(mockServices.bulkImportService.bulkImport).toHaveBeenCalledWith(
        expect.objectContaining({
          batch_size: 100,
          auto_deduplicate: true,
          create_relations: true,
          user_id: 'user-123',
          source: 'csv_import_session-123',
        })
      );
    });

    it('should handle partial import with errors', async () => {
      mockServices.entityService.getEntity = vi
        .fn()
        .mockResolvedValue(mockSession);

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            ...sampleParsedData,
            preview_rows: [
              {
                first_name: 'John',
                last_name: 'Doe',
                email: 'john@example.com',
              },
              { first_name: 'Jane', email: 'invalid' }, // Invalid
            ],
          },
        });

      mockServices.bulkImportService.bulkImport = vi.fn().mockResolvedValue({
        success: true,
        data: {
          total_processed: 2,
          successful: 1,
          failed: 1,
          created: [{ id: 'contact-1' }],
          errors: [{ index: 1, error: 'Invalid email format' }],
        },
      });

      const config = registeredHandlers.get('bulk-import:execute')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleColumnMappings,
        import_options: {
          batch_size: 50,
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.successful).toBe(1);
      expect(result.data.failed).toBe(1);
      expect(result.data.errors).toHaveLength(1);
    });

    it('should throw error when session not found', async () => {
      mockServices.entityService.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Session not found',
      });

      const config = registeredHandlers.get('bulk-import:execute')!;
      await expect(
        config.handler({
          mappings: sampleColumnMappings,
          import_options: {},
        })
      ).rejects.toThrow('Session not found');
    });

    it('should throw error when CSV content is missing', async () => {
      mockServices.entityService.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'session-123',
          type: 'ImportSession',
          properties: {
            filename: 'contacts.csv',
            csv_content: undefined,
          },
        },
      });

      const config = registeredHandlers.get('bulk-import:execute')!;
      await expect(
        config.handler({
          mappings: sampleColumnMappings,
          import_options: {},
        })
      ).rejects.toThrow('CSV content not found');
    });

    it('should throw error when CSV content is not a string', async () => {
      mockServices.entityService.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'session-123',
          type: 'ImportSession',
          properties: {
            filename: 'contacts.csv',
            csv_content: { invalid: 'object' }, // Not a string
          },
        },
      });

      const config = registeredHandlers.get('bulk-import:execute')!;
      await expect(
        config.handler({
          session_id: 'session-123',
          mappings: sampleColumnMappings,
          import_options: {},
        })
      ).rejects.toThrow('not a string');
    });

    it('should handle duplicate_handling: create_anyway', async () => {
      mockServices.entityService.getEntity = vi
        .fn()
        .mockResolvedValue(mockSession);

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            ...sampleParsedData,
            preview_rows: [{ first_name: 'John', last_name: 'Doe' }],
          },
        });

      mockServices.bulkImportService.bulkImport = vi.fn().mockResolvedValue({
        success: true,
        data: { total_processed: 1, successful: 1, failed: 0 },
      });

      const config = registeredHandlers.get('bulk-import:execute')!;
      await config.handler({
        session_id: 'session-123',
        mappings: sampleColumnMappings,
        import_options: {
          duplicate_handling: 'create_anyway',
        },
      });

      expect(mockServices.bulkImportService.bulkImport).toHaveBeenCalledWith(
        expect.objectContaining({
          auto_deduplicate: false, // Should be false for 'create_anyway'
        })
      );
    });

    it('should use default batch_size when not provided', async () => {
      mockServices.entityService.getEntity = vi
        .fn()
        .mockResolvedValue(mockSession);

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            ...sampleParsedData,
            preview_rows: [{ first_name: 'John' }],
          },
        });

      mockServices.bulkImportService.bulkImport = vi.fn().mockResolvedValue({
        success: true,
        data: { total_processed: 1, successful: 1, failed: 0 },
      });

      const config = registeredHandlers.get('bulk-import:execute')!;
      await config.handler({
        session_id: 'session-123',
        mappings: sampleColumnMappings,
        import_options: {},
      });

      expect(mockServices.bulkImportService.bulkImport).toHaveBeenCalledWith(
        expect.objectContaining({
          batch_size: 100, // Default value
        })
      );
    });

    it('should transform CSV rows to BulkImportItem format', async () => {
      mockServices.entityService.getEntity = vi
        .fn()
        .mockResolvedValue(mockSession);

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            ...sampleParsedData,
            preview_rows: [
              {
                first_name: 'John',
                last_name: 'Doe',
                email: 'john@example.com',
              },
            ],
          },
        });

      let capturedItems: any;
      mockServices.bulkImportService.bulkImport = vi
        .fn()
        .mockImplementation((options: any) => {
          capturedItems = options.items;
          return {
            success: true,
            data: { total_processed: 1, successful: 1, failed: 0 },
          };
        });

      const config = registeredHandlers.get('bulk-import:execute')!;
      await config.handler({
        session_id: 'session-123',
        mappings: sampleColumnMappings,
        import_options: {},
      });

      expect(capturedItems).toBeDefined();
      expect(capturedItems[0]).toHaveProperty('entity_type', 'Contact');
      expect(capturedItems[0]).toHaveProperty('data');
      expect(capturedItems[0]).toHaveProperty(
        'source',
        'csv_import_session-123'
      );
    });
  });

  describe('bulk-import:get-progress Handler', () => {
    it('should get import progress successfully', async () => {
      mockServices.entityService.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'session-123',
          type: 'ImportSession',
          properties: {
            status: 'in_progress',
            total_rows: 100,
            processed_rows: 50,
            successful_rows: 48,
            failed_rows: 2,
          },
        },
      });

      const config = registeredHandlers.get('bulk-import:get-progress')!;
      const result = await config.handler({
        session_id: 'session-123',
      });

      expect(result.success).toBe(true);
      expect(result.data.status).toBe('in_progress');
      expect(result.data.total_rows).toBe(100);
      expect(result.data.processed_rows).toBe(50);
      expect(result.data.successful_rows).toBe(48);
      expect(result.data.failed_rows).toBe(2);

      expect(mockServices.entityService.getEntity).toHaveBeenCalledWith(
        'session-123'
      );
    });

    it('should handle completed import', async () => {
      mockServices.entityService.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'session-123',
          type: 'ImportSession',
          properties: {
            status: 'completed',
            total_rows: 100,
            processed_rows: 100,
            successful_rows: 100,
            failed_rows: 0,
          },
        },
      });

      const config = registeredHandlers.get('bulk-import:get-progress')!;
      const result = await config.handler({
        session_id: 'session-123',
      });

      expect(result.success).toBe(true);
      expect(result.data.status).toBe('completed');
      expect(result.data.processed_rows).toBe(100);
    });

    it('should throw error when session not found', async () => {
      mockServices.entityService.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });

      const config = registeredHandlers.get('bulk-import:get-progress')!;
      await expect(
        config.handler({
          session_id: 'nonexistent',
        })
      ).rejects.toThrow('Entity not found');
    });

    it('should throw error when entity service not available', async () => {
      mockServices.entityService = undefined;

      const config = registeredHandlers.get('bulk-import:get-progress')!;
      const result = await config.handler({
        session_id: 'session-123',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Entity service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  // ============================================================================
  // Import History Tests (T141-T142)
  // ============================================================================

  describe('bulk-import:get-history Handler', () => {
    it('should get import history successfully', async () => {
      const mockHistory = {
        success: true,
        data: {
          sessions: [
            {
              id: 'session-1',
              filename: 'contacts-2024-01.csv',
              status: 'completed',
              total_rows: 100,
              successful_rows: 98,
              failed_rows: 2,
              created_at: new Date('2024-01-15'),
            },
            {
              id: 'session-2',
              filename: 'contacts-2024-02.csv',
              status: 'completed',
              total_rows: 50,
              successful_rows: 50,
              failed_rows: 0,
              created_at: new Date('2024-02-10'),
            },
          ],
          total_count: 2,
        },
      };

      mockServices.bulkImportService.getImportHistory = vi
        .fn()
        .mockResolvedValue(mockHistory);

      const config = registeredHandlers.get('bulk-import:get-history')!;
      const result = await config.handler({
        limit: 10,
        offset: 0,
      });

      expect(result.success).toBe(true);
      expect(result.data.sessions).toHaveLength(2);
      expect(result.data.total_count).toBe(2);

      expect(
        mockServices.bulkImportService.getImportHistory
      ).toHaveBeenCalledWith({
        limit: 10,
        offset: 0,
      });
    });

    it('should handle empty history', async () => {
      mockServices.bulkImportService.getImportHistory = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            sessions: [],
            total_count: 0,
          },
        });

      const config = registeredHandlers.get('bulk-import:get-history')!;
      const result = await config.handler({});

      expect(result.success).toBe(true);
      expect(result.data.sessions).toHaveLength(0);
    });

    it('should support pagination', async () => {
      mockServices.bulkImportService.getImportHistory = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            sessions: [],
            total_count: 100,
          },
        });

      const config = registeredHandlers.get('bulk-import:get-history')!;
      await config.handler({
        limit: 20,
        offset: 40,
      });

      expect(
        mockServices.bulkImportService.getImportHistory
      ).toHaveBeenCalledWith({
        limit: 20,
        offset: 40,
      });
    });

    it('should throw error when history retrieval fails', async () => {
      mockServices.bulkImportService.getImportHistory = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Database error',
        });

      const config = registeredHandlers.get('bulk-import:get-history')!;
      await expect(config.handler({})).rejects.toThrow('Database error');
    });

    it('should return SERVICE_UNAVAILABLE when bulk import service not available', async () => {
      mockServices.bulkImportService = undefined;

      const config = registeredHandlers.get('bulk-import:get-history')!;
      const result = await config.handler({});
      expect(result).toMatchObject({
        success: false,
        error: 'Bulk Import service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('bulk-import:get-session Handler', () => {
    it('should get session details successfully', async () => {
      const mockSession = {
        success: true,
        data: {
          id: 'session-123',
          type: 'ImportSession',
          properties: {
            filename: 'contacts.csv',
            file_size: 1024,
            total_rows: 50,
            status: 'completed',
            processed_rows: 50,
            successful_rows: 48,
            failed_rows: 2,
            created_at: new Date(),
          },
        },
      };

      mockServices.entityService.getEntity = vi
        .fn()
        .mockResolvedValue(mockSession);

      const config = registeredHandlers.get('bulk-import:get-session')!;
      const result = await config.handler({
        session_id: 'session-123',
      });

      expect(result.success).toBe(true);
      expect(result.data.id).toBe('session-123');
      expect(result.data.type).toBe('ImportSession');
      expect(result.data.properties.filename).toBe('contacts.csv');

      expect(mockServices.entityService.getEntity).toHaveBeenCalledWith(
        'session-123'
      );
    });

    it('should throw error when session not found', async () => {
      mockServices.entityService.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Session not found',
      });

      const config = registeredHandlers.get('bulk-import:get-session')!;
      await expect(
        config.handler({
          session_id: 'nonexistent',
        })
      ).rejects.toThrow('Session not found');
    });

    it('should throw error when entity service not available', async () => {
      mockServices.entityService = undefined;

      const config = registeredHandlers.get('bulk-import:get-session')!;
      const result = await config.handler({
        session_id: 'session-123',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Entity service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  // ============================================================================
  // Duplicate Detection Tests (T134)
  // ============================================================================

  describe('bulk-import:detect-duplicates Handler', () => {
    it('should detect duplicates successfully', async () => {
      const rows = [
        { first_name: 'John', last_name: 'Doe', email: 'john@example.com' },
        { first_name: 'Jane', last_name: 'Smith', email: 'jane@example.com' },
        { first_name: 'John', last_name: 'Doe', email: 'john@example.com' }, // Duplicate
      ];

      mockServices.duplicateDetectionService.batchDetectDuplicates = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            duplicates: [
              {
                row_index: 2,
                matched_contacts: [
                  { id: 'contact-1', similarity: 1.0, match_type: 'exact' },
                ],
              },
            ],
            duplicate_count: 1,
          },
        });

      const config = registeredHandlers.get('bulk-import:detect-duplicates')!;
      const result = await config.handler({
        rows,
      });

      expect(result.success).toBe(true);
      expect(result.data.duplicate_count).toBe(1);
      expect(result.data.duplicates[0].row_index).toBe(2);

      expect(
        mockServices.duplicateDetectionService.batchDetectDuplicates
      ).toHaveBeenCalledWith(rows);
    });

    it('should handle no duplicates found', async () => {
      const rows = [
        { first_name: 'John', last_name: 'Doe', email: 'john@example.com' },
        { first_name: 'Jane', last_name: 'Smith', email: 'jane@example.com' },
      ];

      mockServices.duplicateDetectionService.batchDetectDuplicates = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            duplicates: [],
            duplicate_count: 0,
          },
        });

      const config = registeredHandlers.get('bulk-import:detect-duplicates')!;
      const result = await config.handler({
        rows,
      });

      expect(result.success).toBe(true);
      expect(result.data.duplicate_count).toBe(0);
      expect(result.data.duplicates).toHaveLength(0);
    });

    it('should throw error when duplicate detection fails', async () => {
      mockServices.duplicateDetectionService.batchDetectDuplicates = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Detection service unavailable',
        });

      const config = registeredHandlers.get('bulk-import:detect-duplicates')!;
      await expect(
        config.handler({
          rows: [],
        })
      ).rejects.toThrow('Detection service unavailable');
    });

    it('should throw error when duplicate detection service not available', async () => {
      mockServices.duplicateDetectionService = undefined;

      const config = registeredHandlers.get('bulk-import:detect-duplicates')!;
      const result = await config.handler({
        rows: [],
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Duplicate Detection service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should handle large batches of rows', async () => {
      const largeRowSet = Array.from({ length: 500 }, (_, i) => ({
        first_name: `User${i}`,
        last_name: 'Test',
        email: `user${i}@example.com`,
      }));

      mockServices.duplicateDetectionService.batchDetectDuplicates = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            duplicates: [],
            duplicate_count: 0,
          },
        });

      const config = registeredHandlers.get('bulk-import:detect-duplicates')!;
      const result = await config.handler({
        rows: largeRowSet,
      });

      expect(result.success).toBe(true);
      expect(
        mockServices.duplicateDetectionService.batchDetectDuplicates
      ).toHaveBeenCalledWith(largeRowSet);
    });
  });

  // ============================================================================
  // Error Handling and Edge Cases
  // ============================================================================

  describe('Error Handling', () => {
    it('should handle service exceptions gracefully', async () => {
      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockRejectedValue(new Error('Unexpected error'));

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await expect(
        config.handler({
          file_content: sampleCSVContent,
          file_name: 'contacts.csv',
        })
      ).rejects.toThrow('Unexpected error');
    });

    it('should handle malformed CSV data', async () => {
      const malformedCSV = 'name,email\nJohn"Doe,john@example.com\n';

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'CSV parsing errors: Unclosed quote',
        });

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      await expect(
        config.handler({
          file_content: malformedCSV,
          file_name: 'malformed.csv',
        })
      ).rejects.toThrow('parsing errors');
    });

    it('should handle empty CSV files', async () => {
      const emptyCSV = 'first_name,last_name\n'; // CSV with headers only

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            filename: 'empty.csv',
            file_size: 23,
            total_rows: 0,
            columns: ['first_name', 'last_name'],
            preview_rows: [],
          },
        });

      mockServices.bulkImportService.createImportSession = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { id: 'session-empty' },
        });

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_content: emptyCSV,
        file_name: 'empty.csv',
      });

      expect(result.success).toBe(true);
      expect(result.data.parse_result.total_rows).toBe(0);
      expect(result.data.parse_result.columns).toHaveLength(2);
    });

    it('should handle CSV with only headers', async () => {
      const headersOnlyCSV = 'first_name,last_name,email';

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            filename: 'headers.csv',
            file_size: 29,
            total_rows: 0,
            columns: ['first_name', 'last_name', 'email'],
            preview_rows: [],
          },
        });

      mockServices.bulkImportService.createImportSession = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { id: 'session-headers' },
        });

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_content: headersOnlyCSV,
        file_name: 'headers.csv',
      });

      expect(result.success).toBe(true);
      expect(result.data.parse_result.total_rows).toBe(0);
      expect(result.data.parse_result.columns).toHaveLength(3);
    });

    it('should handle special characters in CSV data', async () => {
      const specialCharsCSV = `name,email
"O'Reilly, John",john@example.com
"Marie-Claire",marie@example.com
"José García",jose@example.com`;

      mockServices.csvParserService.parseCSVContent = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            filename: 'special.csv',
            file_size: specialCharsCSV.length,
            total_rows: 3,
            columns: ['name', 'email'],
            preview_rows: [
              { name: "O'Reilly, John", email: 'john@example.com' },
              { name: 'Marie-Claire', email: 'marie@example.com' },
              { name: 'José García', email: 'jose@example.com' },
            ],
          },
        });

      mockServices.bulkImportService.createImportSession = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { id: 'session-special' },
        });

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_content: specialCharsCSV,
        file_name: 'special.csv',
      });

      expect(result.success).toBe(true);
      expect(result.data.parse_result.total_rows).toBe(3);
    });

    it('should handle different CSV delimiters', async () => {
      const semicolonCSV = 'name;email\nJohn Doe;john@example.com';

      mockServices.csvParserService.parseCSVFile = vi.fn().mockResolvedValue({
        success: true,
        data: {
          filename: 'semicolon.csv',
          file_size: semicolonCSV.length,
          total_rows: 1,
          detected_delimiter: ';',
          columns: ['name', 'email'],
          preview_rows: [{ name: 'John Doe', email: 'john@example.com' }],
        },
      });

      mockServices.bulkImportService.createImportSession = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { id: 'session-semicolon' },
        });

      const { readFile } = await import('node:fs/promises');
      (readFile as any).mockResolvedValue(semicolonCSV);

      const config = registeredHandlers.get('bulk-import:upload-csv')!;
      const result = await config.handler({
        file_path: '/home/testuser/Documents/semicolon.csv',
      });

      expect(result.success).toBe(true);
      expect(result.data.parse_result.detected_delimiter).toBe(';');
    });
  });
});
