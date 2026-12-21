// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the shared bulk-import helper functions
 * (src/electron/handlers/migrated/bulkImport/bulkImportHelpers.ts).
 *
 * Direct-module test — the parent router test
 * (tests/unit/handlers/bulkImportHandlers.test.ts) only exercises these
 * helpers indirectly through the full handler pipeline.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  assertPathWithinHome,
  parseCsvFromSession,
  applyColumnMappings,
} from '../../../../src/electron/handlers/migrated/bulkImport/bulkImportHelpers';
import type { BulkImportHandlerServices } from '../../../../src/electron/handlers/migrated/bulk-import-services.types';

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/home/testuser'),
  },
}));

vi.mock('node:fs', async () => {
  const pathMod = await import('path');
  const impl = (p: string) => pathMod.resolve(p);
  return {
    default: { realpathSync: vi.fn().mockImplementation(impl) },
    realpathSync: vi.fn().mockImplementation(impl),
  };
});

describe('bulkImportHelpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ==========================================================================
  // assertPathWithinHome
  // ==========================================================================

  describe('assertPathWithinHome', () => {
    it('returns the resolved path when it is within the home directory', async () => {
      const fsSync = await import('node:fs');
      (fsSync.realpathSync as any).mockReturnValue(
        '/home/testuser/Documents/contacts.csv'
      );

      const result = assertPathWithinHome(
        '/home/testuser/Documents/contacts.csv'
      );

      expect(result).toBe('/home/testuser/Documents/contacts.csv');
    });

    it('allows the home directory itself (exact match)', async () => {
      const fsSync = await import('node:fs');
      (fsSync.realpathSync as any).mockReturnValue('/home/testuser');

      const result = assertPathWithinHome('/home/testuser');

      expect(result).toBe('/home/testuser');
    });

    it('throws when the resolved path is outside the home directory', async () => {
      const fsSync = await import('node:fs');
      (fsSync.realpathSync as any).mockReturnValue('/etc/passwd');

      expect(() => assertPathWithinHome('/etc/passwd')).toThrow(
        'File path must be within user home directory'
      );
    });

    it('throws when a symlink resolves outside the home directory', async () => {
      const fsSync = await import('node:fs');
      // Simulate a symlink inside home that resolves outside it.
      (fsSync.realpathSync as any).mockReturnValue('/etc/shadow');

      expect(() =>
        assertPathWithinHome('/home/testuser/innocuous-looking-link')
      ).toThrow('File path must be within user home directory');
    });

    it('propagates realpathSync errors for nonexistent paths', async () => {
      const fsSync = await import('node:fs');
      (fsSync.realpathSync as any).mockImplementation(() => {
        throw new Error('ENOENT: no such file or directory');
      });

      expect(() =>
        assertPathWithinHome('/home/testuser/does-not-exist.csv')
      ).toThrow('ENOENT');
    });
  });

  // ==========================================================================
  // parseCsvFromSession
  // ==========================================================================

  describe('parseCsvFromSession', () => {
    function makeServices(overrides: Partial<BulkImportHandlerServices> = {}) {
      return {
        entityService: { getEntity: vi.fn() },
        csvParserService: { parseCSVContent: vi.fn() },
        bulkImportService: {},
        columnMappingService: {},
        validationService: {},
        duplicateDetectionService: {},
        ...overrides,
      } as unknown as BulkImportHandlerServices;
    }

    it('returns rows + filename on a successful parse', async () => {
      const services = makeServices();
      (services.entityService!.getEntity as any).mockResolvedValue({
        success: true,
        data: {
          id: 'session-1',
          properties: {
            csv_content: 'a,b\n1,2',
            filename: 'contacts.csv',
          },
        },
      });
      (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
        success: true,
        data: { preview_rows: [{ a: '1', b: '2' }] },
      });

      const result = await parseCsvFromSession(services, 'session-1');

      expect(result).toEqual({
        rows: [{ a: '1', b: '2' }],
        filename: 'contacts.csv',
      });
      expect(services.csvParserService!.parseCSVContent).toHaveBeenCalledWith(
        'a,b\n1,2',
        'contacts.csv',
        9999999
      );
    });

    it('throws "Session not found" when getEntity fails, ignoring the upstream error message', async () => {
      const services = makeServices();
      (services.entityService!.getEntity as any).mockResolvedValue({
        success: false,
        error: 'Some completely different upstream error',
      });

      await expect(
        parseCsvFromSession(services, 'session-missing')
      ).rejects.toThrow('Session not found');
    });

    it('throws "Session not found" when getEntity succeeds but data is missing', async () => {
      const services = makeServices();
      (services.entityService!.getEntity as any).mockResolvedValue({
        success: true,
        data: undefined,
      });

      await expect(
        parseCsvFromSession(services, 'session-missing')
      ).rejects.toThrow('Session not found');
    });

    it('throws "CSV content not found in session" when csv_content is missing', async () => {
      const services = makeServices();
      (services.entityService!.getEntity as any).mockResolvedValue({
        success: true,
        data: { id: 'session-1', properties: { filename: 'x.csv' } },
      });

      await expect(parseCsvFromSession(services, 'session-1')).rejects.toThrow(
        'CSV content not found in session'
      );
    });

    it('throws a TypeError naming the actual typeof when csv_content is not a string', async () => {
      const services = makeServices();
      (services.entityService!.getEntity as any).mockResolvedValue({
        success: true,
        data: {
          id: 'session-1',
          properties: { csv_content: { not: 'a string' }, filename: 'x.csv' },
        },
      });

      await expect(parseCsvFromSession(services, 'session-1')).rejects.toThrow(
        'CSV content is not a string, got object'
      );
      await expect(
        parseCsvFromSession(services, 'session-1')
      ).rejects.toBeInstanceOf(TypeError);
    });

    it('uses filenameFallback when session filename is missing', async () => {
      const services = makeServices();
      (services.entityService!.getEntity as any).mockResolvedValue({
        success: true,
        data: { id: 'session-1', properties: { csv_content: 'a,b\n1,2' } },
      });
      (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
        success: true,
        data: { preview_rows: [] },
      });

      const result = await parseCsvFromSession(services, 'session-1', {
        filenameFallback: 'unknown.csv',
      });

      expect(result.filename).toBe('unknown.csv');
      expect(services.csvParserService!.parseCSVContent).toHaveBeenCalledWith(
        'a,b\n1,2',
        'unknown.csv',
        9999999
      );
    });

    it('throws "Filename not found in session" when filename is missing and no fallback is given', async () => {
      const services = makeServices();
      (services.entityService!.getEntity as any).mockResolvedValue({
        success: true,
        data: { id: 'session-1', properties: { csv_content: 'a,b\n1,2' } },
      });

      await expect(parseCsvFromSession(services, 'session-1')).rejects.toThrow(
        'Filename not found in session'
      );
    });

    it('treats an empty-string filename as missing (fails the length>0 check) and uses the fallback', async () => {
      const services = makeServices();
      (services.entityService!.getEntity as any).mockResolvedValue({
        success: true,
        data: {
          id: 'session-1',
          properties: { csv_content: 'a,b\n1,2', filename: '' },
        },
      });
      (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
        success: true,
        data: { preview_rows: [] },
      });

      const result = await parseCsvFromSession(services, 'session-1', {
        filenameFallback: 'unknown.csv',
      });
      // Empty-string filename falls through to the fallback branch.
      expect(result.filename).toBe('unknown.csv');
    });

    it('throws parseResult.error when CSV parsing fails', async () => {
      const services = makeServices();
      (services.entityService!.getEntity as any).mockResolvedValue({
        success: true,
        data: {
          id: 'session-1',
          properties: { csv_content: 'a,b\n1,2', filename: 'x.csv' },
        },
      });
      (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
        success: false,
        error: 'Malformed CSV row 3',
      });

      await expect(parseCsvFromSession(services, 'session-1')).rejects.toThrow(
        'Malformed CSV row 3'
      );
    });

    it('throws "Failed to parse CSV" fallback when parse fails without an error message', async () => {
      const services = makeServices();
      (services.entityService!.getEntity as any).mockResolvedValue({
        success: true,
        data: {
          id: 'session-1',
          properties: { csv_content: 'a,b\n1,2', filename: 'x.csv' },
        },
      });
      (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
        success: false,
      });

      await expect(parseCsvFromSession(services, 'session-1')).rejects.toThrow(
        'Failed to parse CSV'
      );
    });
  });

  // ==========================================================================
  // applyColumnMappings
  // ==========================================================================

  describe('applyColumnMappings', () => {
    it('maps a matched column to the target field', () => {
      const rows = [{ csv_first: 'John', csv_last: 'Doe' }];
      const mappings = [
        { csv_column_name: 'csv_first', mapped_to_field: 'first_name' },
        { csv_column_name: 'csv_last', mapped_to_field: 'last_name' },
      ];

      const result = applyColumnMappings(rows, mappings);

      expect(result).toEqual([{ first_name: 'John', last_name: 'Doe' }]);
    });

    it('converts UI camelCase PersonalFlowField values to KG snake_case keys', () => {
      const rows = [
        {
          'First Name': 'Jane',
          'Last Name': 'Doe',
          Title: 'Engineer',
        },
      ];
      const mappings = [
        { csv_column_name: 'First Name', mapped_to_field: 'firstName' },
        { csv_column_name: 'Last Name', mapped_to_field: 'lastName' },
        { csv_column_name: 'Title', mapped_to_field: 'jobTitle' },
      ];

      const result = applyColumnMappings(rows, mappings);

      expect(result).toEqual([
        { first_name: 'Jane', last_name: 'Doe', job_title: 'Engineer' },
      ]);
    });

    it('skips a column the user set to "don\'t import" (mapped_to_field: null)', () => {
      const rows = [{ csv_first: 'John', notes: 'skip me' }];
      const mappings = [
        { csv_column_name: 'csv_first', mapped_to_field: 'first_name' },
        { csv_column_name: 'notes', mapped_to_field: null },
      ];

      const result = applyColumnMappings(rows, mappings);

      expect(result).toEqual([{ first_name: 'John' }]);
    });

    it('drops a row whose only present columns are unmapped (no mapped_to_field)', () => {
      const rows = [{ ignored_col: 'value' }];
      const mappings = [{ csv_column_name: 'ignored_col' }]; // no mapped_to_field

      const result = applyColumnMappings(rows, mappings);

      expect(result).toEqual([]);
    });

    it('drops a row whose mapped column value is an empty string (truthy check, not key-exists)', () => {
      const rows = [{ csv_first: '', csv_last: 'Doe' }];
      const mappings = [
        { csv_column_name: 'csv_first', mapped_to_field: 'first_name' },
        { csv_column_name: 'csv_last', mapped_to_field: 'last_name' },
      ];

      const result = applyColumnMappings(rows, mappings);

      // csv_first is empty string (falsy) so first_name is not set; csv_last
      // is truthy so last_name IS set — row survives with only last_name.
      expect(result).toEqual([{ last_name: 'Doe' }]);
    });

    it('drops a row entirely when every mapped column value is falsy', () => {
      const rows = [{ csv_first: '', csv_last: '' }];
      const mappings = [
        { csv_column_name: 'csv_first', mapped_to_field: 'first_name' },
        { csv_column_name: 'csv_last', mapped_to_field: 'last_name' },
      ];

      const result = applyColumnMappings(rows, mappings);

      expect(result).toEqual([]);
    });

    it('ignores mappings with no mapped_to_field even if the row value is present', () => {
      const rows = [{ csv_first: 'John', unmapped_col: 'present' }];
      const mappings = [
        { csv_column_name: 'csv_first', mapped_to_field: 'first_name' },
        { csv_column_name: 'unmapped_col' }, // no mapped_to_field
      ];

      const result = applyColumnMappings(rows, mappings);

      expect(result).toEqual([{ first_name: 'John' }]);
    });

    it('returns an empty array for an empty rows input', () => {
      expect(
        applyColumnMappings(
          [],
          [{ csv_column_name: 'x', mapped_to_field: 'y' }]
        )
      ).toEqual([]);
    });

    it('processes multiple rows independently, dropping only the empty ones', () => {
      const rows = [
        { csv_first: 'John' },
        { csv_first: '' },
        { csv_first: 'Jane' },
      ];
      const mappings = [
        { csv_column_name: 'csv_first', mapped_to_field: 'first_name' },
      ];

      const result = applyColumnMappings(rows, mappings);

      expect(result).toEqual([{ first_name: 'John' }, { first_name: 'Jane' }]);
    });
  });
});
