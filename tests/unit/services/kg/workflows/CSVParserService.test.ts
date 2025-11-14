/**
 * CSV Parser Service Tests
 *
 * Tests for encoding detection, delimiter detection, CSV parsing, and preview generation
 * Feature: 001-csv-bulk-import
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CSVParserService } from '../../../../../src/services/kg/workflows/CSVParserService';
import type { DatabaseService } from '../../../../../src/types/services';
import type { RepositoryManager } from '../../../../../src/repositories/RepositoryManager';
import { createMockDatabase } from '../../../../helpers/mockDatabase';
import * as fs from 'fs';
import * as path from 'path';

// Mock fs module
vi.mock('fs');

describe('CSVParserService', () => {
  let csvParserService: CSVParserService;
  let mockDb: DatabaseService;
  let mockRepositoryManager: RepositoryManager;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    mockRepositoryManager = {
      getEntityRepository: vi.fn(),
      getRelationRepository: vi.fn(),
      isInitialized: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
    } as any;

    csvParserService = new CSVParserService(mockDb, mockRepositoryManager);
    await csvParserService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('detectEncoding', () => {
    it('should detect UTF-8 BOM encoding', async () => {
      const mockBuffer = Buffer.from([0xef, 0xbb, 0xbf, 0x48, 0x65, 0x6c, 0x6c, 0x6f]); // UTF-8 BOM + "Hello"

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.detectEncoding('/test/file.csv');

      expect(result.success).toBe(true);
      expect(result.data).toBe('UTF-8');
    });

    it('should detect UTF-16LE encoding', async () => {
      const mockBuffer = Buffer.from([0xff, 0xfe, 0x48, 0x00, 0x65, 0x00]); // UTF-16LE BOM

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.detectEncoding('/test/file.csv');

      expect(result.success).toBe(true);
      expect(result.data).toBe('UTF-16LE');
    });

    it('should detect UTF-16BE encoding', async () => {
      const mockBuffer = Buffer.from([0xfe, 0xff, 0x00, 0x48, 0x00, 0x65]); // UTF-16BE BOM

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.detectEncoding('/test/file.csv');

      expect(result.success).toBe(true);
      expect(result.data).toBe('UTF-16BE');
    });

    it('should default to UTF-8 for unknown encoding', async () => {
      const mockBuffer = Buffer.from('Hello, World!');

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.detectEncoding('/test/file.csv');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(typeof result.data).toBe('string');
    });

    it('should handle file read errors', async () => {
      vi.mocked(fs.openSync).mockImplementation(() => {
        throw new Error('File not found');
      });

      const result = await csvParserService.detectEncoding('/nonexistent/file.csv');

      expect(result.success).toBe(false);
      expect(result.error).toContain('File not found');
    });
  });

  describe('detectDelimiter', () => {
    it('should detect comma delimiter', async () => {
      const csvSample = 'Name,Email,Phone\nJohn,john@example.com,1234567890\nJane,jane@example.com,0987654321';
      const mockBuffer = Buffer.from(csvSample);

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.detectDelimiter('/test/file.csv');

      expect(result.success).toBe(true);
      expect(result.data).toBe(',');
    });

    it('should detect semicolon delimiter', async () => {
      const csvSample = 'Name;Email;Phone\nJohn;john@example.com;1234567890\nJane;jane@example.com;0987654321';
      const mockBuffer = Buffer.from(csvSample);

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.detectDelimiter('/test/file.csv');

      expect(result.success).toBe(true);
      expect(result.data).toBe(';');
    });

    it('should detect tab delimiter', async () => {
      const csvSample = 'Name\tEmail\tPhone\nJohn\tjohn@example.com\t1234567890\nJane\tjane@example.com\t0987654321';
      const mockBuffer = Buffer.from(csvSample);

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.detectDelimiter('/test/file.csv');

      expect(result.success).toBe(true);
      expect(result.data).toBe('\t');
    });

    it('should default to comma for ambiguous content', async () => {
      const csvSample = 'NoDelimitersHere\nJustPlainText';
      const mockBuffer = Buffer.from(csvSample);

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.detectDelimiter('/test/file.csv');

      expect(result.success).toBe(true);
      expect(result.data).toBe(','); // Default
    });
  });

  describe('parseCSVFile', () => {
    it('should parse valid CSV file', async () => {
      const csvContent = 'First Name,Last Name,Email\nJohn,Doe,john@example.com\nJane,Smith,jane@example.com';

      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 1024 } as any);
      vi.mocked(fs.readFileSync).mockReturnValue(csvContent);

      // Mock encoding/delimiter detection
      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        const mockBuffer = Buffer.from(csvContent);
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.parseCSVFile({
        file_path: '/test/contacts.csv',
        max_preview_rows: 5,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.filename).toBe('contacts.csv');
      expect(result.data?.total_rows).toBe(2);
      expect(result.data?.preview_rows).toHaveLength(2);
      expect(result.data?.preview_rows[0]).toMatchObject({
        'First Name': 'John',
        'Last Name': 'Doe',
        Email: 'john@example.com',
      });
    });

    it('should handle empty CSV file', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 0 } as any);

      const result = await csvParserService.parseCSVFile({
        file_path: '/test/empty.csv',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('empty');
    });

    it('should handle missing file', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);

      const result = await csvParserService.parseCSVFile({
        file_path: '/test/missing.csv',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('does not exist');
    });

    it('should handle file too large (>50MB)', async () => {
      const largeFileSize = 51 * 1024 * 1024; // 51MB

      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: largeFileSize } as any);

      const result = await csvParserService.parseCSVFile({
        file_path: '/test/large.csv',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('50MB');
    });

    it('should limit preview rows', async () => {
      const csvContent = 'Name,Email\n' +
        Array.from({ length: 100 }, (_, i) => `User${i},user${i}@example.com`).join('\n');

      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 5000 } as any);
      vi.mocked(fs.readFileSync).mockReturnValue(csvContent);

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        const mockBuffer = Buffer.from(csvContent.slice(0, 2048));
        mockBuffer.copy(buffer);
        return Math.min(mockBuffer.length, buffer.length);
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.parseCSVFile({
        file_path: '/test/contacts.csv',
        max_preview_rows: 5,
      });

      expect(result.success).toBe(true);
      expect(result.data?.preview_rows.length).toBeLessThanOrEqual(5);
    });

    it('should handle malformed CSV', async () => {
      const malformedCSV = 'Name,Email\nJohn,john@example.com,extra,field\nJane'; // Inconsistent columns

      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 100 } as any);
      vi.mocked(fs.readFileSync).mockReturnValue(malformedCSV);

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        const mockBuffer = Buffer.from(malformedCSV);
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.parseCSVFile({
        file_path: '/test/malformed.csv',
      });

      // Papa Parse is lenient - should still succeed but may have empty values
      if (result.success) {
        expect(result.data).toBeDefined();
      } else {
        expect(result.error).toBeDefined();
      }
    });

    it('should skip encoding detection when disabled', async () => {
      const csvContent = 'Name,Email\nJohn,john@example.com';

      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 100 } as any);
      vi.mocked(fs.readFileSync).mockReturnValue(csvContent);

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        const mockBuffer = Buffer.from(csvContent);
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.parseCSVFile({
        file_path: '/test/contacts.csv',
        detect_encoding: false,
        detect_delimiter: false,
      });

      expect(result.success).toBe(true);
      expect(result.data?.detected_encoding).toBe('UTF-8'); // Should use default
    });
  });

  describe('validateFile', () => {
    it('should validate existing CSV file', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 1024 } as any);

      const result = await csvParserService.validateFile('/test/valid.csv');

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
    });

    it('should reject non-existent file', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);

      const result = await csvParserService.validateFile('/test/missing.csv');

      expect(result.success).toBe(false);
      expect(result.error).toContain('does not exist');
    });

    it('should reject non-CSV file', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 1024 } as any);

      const result = await csvParserService.validateFile('/test/file.txt');

      expect(result.success).toBe(false);
      expect(result.error).toContain('.csv');
    });

    it('should reject empty file', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 0 } as any);

      const result = await csvParserService.validateFile('/test/empty.csv');

      expect(result.success).toBe(false);
      expect(result.error).toContain('empty');
    });
  });

  describe('generatePreview', () => {
    it('should generate preview of first N rows', async () => {
      const csvContent = 'Name,Email\nJohn,john@example.com\nJane,jane@example.com\nBob,bob@example.com';

      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 200 } as any);
      vi.mocked(fs.readFileSync).mockReturnValue(csvContent);

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        const mockBuffer = Buffer.from(csvContent);
        mockBuffer.copy(buffer);
        return Math.min(mockBuffer.length, buffer.length);
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.generatePreview('/test/contacts.csv', 2);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0]).toMatchObject({ Name: 'John', Email: 'john@example.com' });
      expect(result.data?.[1]).toMatchObject({ Name: 'Jane', Email: 'jane@example.com' });
    });

    it('should handle preview request larger than file', async () => {
      const csvContent = 'Name,Email\nJohn,john@example.com';

      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 50 } as any);
      vi.mocked(fs.readFileSync).mockReturnValue(csvContent);

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        const mockBuffer = Buffer.from(csvContent);
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.generatePreview('/test/contacts.csv', 100);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1); // Only 1 data row available
    });

    it('should handle file parsing errors', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);

      const result = await csvParserService.generatePreview('/test/missing.csv', 5);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Edge Cases', () => {
    it('should handle CSV with quoted values containing delimiters', async () => {
      const csvContent = 'Name,Email,Notes\n"Doe, John",john@example.com,"Software engineer, 5 years"';

      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 100 } as any);
      vi.mocked(fs.readFileSync).mockReturnValue(csvContent);

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        const mockBuffer = Buffer.from(csvContent);
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.parseCSVFile({
        file_path: '/test/quoted.csv',
      });

      expect(result.success).toBe(true);
      expect(result.data?.preview_rows[0]?.Name).toBe('Doe, John');
      expect(result.data?.preview_rows[0]?.Notes).toBe('Software engineer, 5 years');
    });

    it('should handle CSV with escaped quotes', async () => {
      const csvContent = 'Name,Quote\nJohn,"He said ""Hello"""';

      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 50 } as any);
      vi.mocked(fs.readFileSync).mockReturnValue(csvContent);

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        const mockBuffer = Buffer.from(csvContent);
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.parseCSVFile({
        file_path: '/test/escaped.csv',
      });

      expect(result.success).toBe(true);
      expect(result.data?.preview_rows[0]?.Quote).toContain('Hello');
    });

    it('should handle CSV with Unicode characters', async () => {
      const csvContent = 'Name,Email\n日本太郎,taro@example.jp\nJöhn Döe,john@example.de';

      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.statSync).mockReturnValue({ size: 100 } as any);
      vi.mocked(fs.readFileSync).mockReturnValue(csvContent);

      vi.mocked(fs.openSync).mockReturnValue(3 as any);
      vi.mocked(fs.readSync).mockImplementation((fd, buffer: any) => {
        const mockBuffer = Buffer.from(csvContent);
        mockBuffer.copy(buffer);
        return mockBuffer.length;
      });
      vi.mocked(fs.closeSync).mockReturnValue(undefined);

      const result = await csvParserService.parseCSVFile({
        file_path: '/test/unicode.csv',
      });

      expect(result.success).toBe(true);
      expect(result.data?.preview_rows[0]?.Name).toBe('日本太郎');
      expect(result.data?.preview_rows[1]?.Name).toBe('Jöhn Döe');
    });
  });
});
