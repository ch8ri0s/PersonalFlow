// SPDX-License-Identifier: EUPL-1.2
/**
 * CSV Utility Functions
 *
 * Helper functions for CSV parsing and processing
 * Feature: 001-csv-bulk-import
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { CSVDelimiter } from '../types/bulkImport';

/**
 * Check if file exists and is accessible
 */
export function fileExists(filePath: string): boolean {
  try {
    return fs.existsSync(filePath);
  } catch {
    return false;
  }
}

/**
 * Get file size in bytes
 */
export function getFileSize(filePath: string): number {
  try {
    const stats = fs.statSync(filePath);
    return stats.size;
  } catch {
    return 0;
  }
}

/**
 * Check if file is a CSV file
 */
export function isCSVFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return ext === '.csv';
}

/**
 * Read file sample for analysis
 */
export function readFileSample(
  filePath: string,
  sampleSize: number = 1024
): Buffer {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.alloc(sampleSize);
    const bytesRead = fs.readSync(fd, buffer, 0, sampleSize, 0);
    // A file shorter than the sample leaves the tail zero-filled. Return only
    // the bytes read, or callers see trailing NULs: estimateRowCount divided
    // by the padded length and returned 0 for small files.
    return buffer.subarray(0, bytesRead);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Detect delimiter by counting occurrences in first few lines
 */
export function detectDelimiterFromSample(sample: string): CSVDelimiter | null {
  const lines = sample.split('\n').slice(0, 5); // First 5 lines
  if (lines.length === 0) return null;

  const counts = countDelimitersInLines(lines);
  const bestDelimiter = findBestDelimiter(counts);

  return bestDelimiter || ','; // Default to comma
}

/**
 * Count delimiter occurrences in lines
 */
function countDelimitersInLines(
  lines: string[]
): Record<CSVDelimiter, number[]> {
  const delimiters: CSVDelimiter[] = [',', ';', '\t'];
  const counts: Record<CSVDelimiter, number[]> = {
    ',': [],
    ';': [],
    '\t': [],
  };

  for (const line of lines) {
    if (line.trim().length === 0) continue;

    for (const delimiter of delimiters) {
      counts[delimiter].push(
        (line.match(new RegExp(`\\${delimiter}`, 'g')) || []).length
      );
    }
  }

  return counts;
}

/**
 * Find delimiter with best consistency score
 */
function findBestDelimiter(
  counts: Record<CSVDelimiter, number[]>
): CSVDelimiter | null {
  const delimiters: CSVDelimiter[] = [',', ';', '\t'];
  let bestDelimiter: CSVDelimiter | null = null;
  let bestScore = 0;

  for (const delimiter of delimiters) {
    const delimiterCounts = counts[delimiter];
    if (delimiterCounts.length === 0) continue;

    const score = calculateDelimiterScore(delimiterCounts);

    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delimiter;
    }
  }

  return bestDelimiter;
}

/**
 * Calculate consistency score for delimiter
 */
function calculateDelimiterScore(delimiterCounts: number[]): number {
  const avgCount =
    delimiterCounts.reduce((a, b) => a + b, 0) / delimiterCounts.length;
  if (avgCount === 0) return 0;

  const variance =
    delimiterCounts.reduce(
      (sum, count) => sum + Math.pow(count - avgCount, 2),
      0
    ) / delimiterCounts.length;

  // Score: high average count with low variance
  return avgCount / (1 + variance);
}

/**
 * Sanitize CSV value (remove quotes, trim)
 */
export function sanitizeCSVValue(value: string): string {
  if (typeof value !== 'string') return String(value);

  let sanitized = value.trim();

  // Remove surrounding quotes
  if (
    (sanitized.startsWith('"') && sanitized.endsWith('"')) ||
    (sanitized.startsWith("'") && sanitized.endsWith("'"))
  ) {
    sanitized = sanitized.slice(1, -1);
  }

  // Unescape double quotes
  sanitized = sanitized.replace(/""/g, '"');

  return sanitized.trim();
}

/**
 * Normalize column name for comparison
 */
export function normalizeColumnName(columnName: string): string {
  return columnName
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

/**
 * Estimate number of rows in CSV file
 */
export function estimateRowCount(filePath: string): number {
  const fileSize = getFileSize(filePath);
  const sample = readFileSample(filePath, 10240); // 10KB sample
  const sampleText = sample.toString('utf-8');
  const sampleLines = sampleText.split('\n').length;
  const avgBytesPerLine = sample.length / sampleLines;

  return Math.floor(fileSize / avgBytesPerLine);
}

/**
 * Escape a value for CSV output with formula injection protection (OWASP)
 */
export function escapeCsvValue(value: string): string {
  // Protect against CSV formula injection (OWASP)
  if (value.length > 0 && /^[=+\-@\t\r]/.test(value)) {
    value = `'${value}`;
  }

  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Validate CSV file constraints
 */
export interface CSVValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateCSVFile(filePath: string): CSVValidationResult {
  const errors: string[] = [];

  // Check if file exists
  if (!fileExists(filePath)) {
    errors.push('File does not exist');
    return { valid: false, errors };
  }

  // Check if file is CSV
  if (!isCSVFile(filePath)) {
    errors.push('File must be a CSV file (.csv extension)');
  }

  // Check file size (50MB limit)
  const fileSize = getFileSize(filePath);
  const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
  if (fileSize === 0) {
    errors.push('File is empty');
  } else if (fileSize > MAX_FILE_SIZE) {
    errors.push(
      `File size (${(fileSize / 1024 / 1024).toFixed(2)}MB) exceeds 50MB limit`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
