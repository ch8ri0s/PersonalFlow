// SPDX-License-Identifier: EUPL-1.2
/**
 * CSV Parser Service
 *
 * Handles CSV file parsing, encoding detection, and delimiter detection
 * Feature: 001-csv-bulk-import
 */

import * as fs from 'fs';
// papaparse is a UMD module. Using `import * as Papa from 'papaparse'`
// causes the bundler to wrap it in a synthetic namespace where the
// real functions end up on `Papa.default.parse` in ESM-wrapped builds.
// The default import works consistently across electron-vite's main-
// process bundle and Node.js CommonJS (where vitest runs the unit
// tests). Discovered when the end-to-end CSV upload test hit
// "Papa.parse is not a function" at runtime even though the unit
// tests passed (they mock Papa entirely and never exercise the real
// module shape). Story 10.1 post-review discovery.
import Papa from 'papaparse';
import chardet from 'chardet';
import { BaseService } from '../../BaseService';
import type { DatabaseService } from '../../../types/services';
import type { RepositoryManager } from '../../../repositories/RepositoryManager';
import type { ServiceResult } from '../../../types/services';
import type {
  CSVParseResult,
  CSVParseOptions,
  CSVDelimiter,
} from '../../../types/bulkImport';
import {
  validateCSVFile,
  readFileSample,
  detectDelimiterFromSample,
  getFileSize,
  sanitizeCsvRow,
} from '../../../utils/csvUtils';
import { safeExecute } from '../../../utils/modernErrorHandling';
import * as path from 'path';

export class CSVParserService extends BaseService {
  constructor(db: DatabaseService, repositoryManager: RepositoryManager) {
    super('CSVParserService', db, repositoryManager);
  }

  /**
   * Service-specific initialization
   */
  protected async initializeService(): Promise<void> {
    // No additional initialization needed for CSV parser
  }

  /**
   * Detect file encoding using chardet (T020)
   */
  async detectEncoding(filePath: string): Promise<ServiceResult<string>> {
    return safeExecute(
      async () => {
        // Read file sample for encoding detection
        const sample = readFileSample(filePath, 10240); // 10KB sample

        // Check for BOM (Byte Order Mark)
        if (sample[0] === 0xef && sample[1] === 0xbb && sample[2] === 0xbf) {
          return 'UTF-8';
        }
        if (sample[0] === 0xff && sample[1] === 0xfe) {
          return 'UTF-16LE';
        }
        if (sample[0] === 0xfe && sample[1] === 0xff) {
          return 'UTF-16BE';
        }

        // Use chardet for statistical detection
        const detected = chardet.detect(sample);
        return detected || 'UTF-8'; // Default to UTF-8
      },
      {
        service: this.serviceName,
        operation: 'detectEncoding',
        context: 'detectEncoding',
      }
    );
  }

  /**
   * Detect CSV delimiter (T021)
   */
  async detectDelimiter(
    filePath: string
  ): Promise<ServiceResult<CSVDelimiter>> {
    return safeExecute(
      async () => {
        // Read sample for delimiter detection
        const sample = readFileSample(filePath, 2048); // 2KB sample
        const sampleText = sample.toString('utf-8');

        const delimiter = detectDelimiterFromSample(sampleText);
        return delimiter || ','; // Default to comma
      },
      {
        service: this.serviceName,
        operation: 'detectDelimiter',
        context: 'detectDelimiter',
      }
    );
  }

  /**
   * Detect encoding for file
   */
  private async detectFileEncoding(
    file_path: string,
    detect_encoding: boolean
  ): Promise<string> {
    if (!detect_encoding) {
      return 'UTF-8';
    }

    const encodingResult = await this.detectEncoding(file_path);
    return encodingResult.success && encodingResult.data
      ? encodingResult.data
      : 'UTF-8';
  }

  /**
   * Detect delimiter for file
   */
  private async detectFileDelimiter(
    file_path: string,
    detect_delimiter: boolean
  ): Promise<CSVDelimiter> {
    if (!detect_delimiter) {
      return ',';
    }

    const delimiterResult = await this.detectDelimiter(file_path);
    return delimiterResult.success && delimiterResult.data
      ? delimiterResult.data
      : ',';
  }

  /**
   * Parse file content with Papa Parse.
   *
   * Story 10.1 post-review W2: every cell is passed through
   * `sanitizeCsvRow` before being handed back. This neutralizes
   * CSV formula injection at ingest time — any cell starting with
   * `=`, `+`, `-`, or `@` gets a leading single quote so it
   * renders as a literal string if a downstream surface (future
   * exporter, AI prompt, notification) interprets the value as a
   * spreadsheet formula. Done here rather than at the export
   * boundary because (a) it hardens all downstream surfaces at
   * once and (b) a future exporter that forgets to call
   * escapeCsvValue would silently reintroduce the vulnerability.
   */
  private parseCsvContent(
    fileContent: string,
    delimiter: CSVDelimiter
  ): Record<string, string>[] {
    const parseResult = Papa.parse<Record<string, string>>(fileContent, {
      header: true,
      delimiter,
      skipEmptyLines: true,
      dynamicTyping: false,
      transformHeader: (header: string) => header.trim(),
      transform: (value: string) => value.trim(),
    });

    if (parseResult.errors.length > 0) {
      throw new Error(
        `CSV parsing errors: ${parseResult.errors.map((e) => e.message).join('; ')}`
      );
    }

    return parseResult.data.map(sanitizeCsvRow);
  }

  /**
   * Build CSV parse result object
   */
  private buildParseResult(
    file_path: string,
    parsedData: Record<string, string>[],
    max_preview_rows: number,
    delimiter: CSVDelimiter,
    encoding: string
  ): CSVParseResult {
    const totalRows = parsedData.length;
    const previewRows = parsedData.slice(0, max_preview_rows);
    const sessionId = `imp-session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const filename = path.basename(file_path);
    const fileSize = getFileSize(file_path);

    return {
      session_id: sessionId,
      filename,
      file_size: fileSize,
      total_rows: totalRows,
      preview_rows: previewRows,
      detected_delimiter: delimiter,
      detected_encoding: encoding,
      has_header_row: true,
    };
  }

  /**
   * Parse CSV file with Papa Parse (T022)
   */
  async parseCSVFile(
    options: CSVParseOptions
  ): Promise<ServiceResult<CSVParseResult>> {
    return safeExecute(
      async () => {
        const {
          file_path,
          max_preview_rows = 5,
          detect_encoding = true,
          detect_delimiter = true,
        } = options;

        // Validate file first
        const validation = validateCSVFile(file_path);
        if (!validation.valid) {
          throw new Error(validation.errors.join('; '));
        }

        // Detect encoding and delimiter
        const encoding = await this.detectFileEncoding(
          file_path,
          detect_encoding
        );
        const delimiter = await this.detectFileDelimiter(
          file_path,
          detect_delimiter
        );

        // Read and parse file content
        const fileContent = fs.readFileSync(file_path, 'utf8');
        const parsedData = this.parseCsvContent(fileContent, delimiter);

        // Build result object
        return this.buildParseResult(
          file_path,
          parsedData,
          max_preview_rows,
          delimiter,
          encoding
        );
      },
      {
        service: this.serviceName,
        operation: 'parseCSVFile',
        context: 'parseCSVFile',
      }
    );
  }

  /**
   * Parse CSV content from string (for browser File API)
   */
  async parseCSVContent(
    fileContent: string,
    fileName: string,
    maxPreviewRows: number = 5
  ): Promise<ServiceResult<CSVParseResult>> {
    return safeExecute(
      async () => {
        // Removed debug logging to fix eslint no-undef error

        // Detect delimiter from content
        const detectDelimiterResult = (content: string): CSVDelimiter => {
          const sample = content.substring(0, 2048);
          return detectDelimiterFromSample(sample) || ',';
        };

        const delimiter = detectDelimiterResult(fileContent);

        // Parse with Papa Parse
        const parseResult = Papa.parse<Record<string, string>>(fileContent, {
          header: true,
          delimiter,
          skipEmptyLines: true,
          dynamicTyping: false,
          transformHeader: (header: string) => header.trim(),
          transform: (value: string) => value.trim(),
        });

        if (parseResult.errors.length > 0) {
          throw new Error(
            `CSV parsing errors: ${parseResult.errors.map((e) => e.message).join('; ')}`
          );
        }

        // Story 10.1 post-review W2: neutralize CSV formula
        // injection on every cell at ingest. See parseCsvContent
        // (private) for the full rationale.
        const sanitizedData = parseResult.data.map(sanitizeCsvRow);
        const totalRows = sanitizedData.length;
        const previewRows = sanitizedData.slice(0, maxPreviewRows);

        // Generate session ID
        const sessionId = `imp-session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const fileSize = Buffer.byteLength(fileContent, 'utf8');

        const result: CSVParseResult = {
          session_id: sessionId,
          filename: fileName,
          file_size: fileSize,
          total_rows: totalRows,
          preview_rows: previewRows,
          detected_delimiter: delimiter,
          detected_encoding: 'UTF-8',
          has_header_row: true,
        };

        return result;
      },
      {
        service: this.serviceName,
        operation: 'parseCSVContent',
        context: 'parseCSVContent',
      }
    );
  }

  /**
   * Validate file (size, format) (T023)
   */
  async validateFile(filePath: string): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        const validation = validateCSVFile(filePath);
        if (!validation.valid) {
          throw new Error(validation.errors.join('; '));
        }
        return true;
      },
      {
        service: this.serviceName,
        operation: 'validateFile',
        context: 'validateFile',
      }
    );
  }

  /**
   * Generate preview (first N rows) (T024)
   */
  async generatePreview(
    filePath: string,
    maxRows: number = 5
  ): Promise<ServiceResult<Array<Record<string, string>>>> {
    return safeExecute(
      async () => {
        const parseResult = await this.parseCSVFile({
          file_path: filePath,
          max_preview_rows: maxRows,
        });

        if (!parseResult.success || !parseResult.data) {
          throw new Error(parseResult.error || 'Failed to parse CSV');
        }

        return parseResult.data.preview_rows;
      },
      {
        service: this.serviceName,
        operation: 'generatePreview',
        context: 'generatePreview',
      }
    );
  }
}
