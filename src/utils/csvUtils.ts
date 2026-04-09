// SPDX-License-Identifier: EUPL-1.2
/**
 * CSV Utility Functions
 *
 * Helper functions for CSV parsing and processing
 * Feature: 001-csv-bulk-import
 */

import * as fs from 'fs';
import * as path from 'path';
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
    fs.readSync(fd, buffer, 0, sampleSize, 0);
    return buffer;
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
 * Sanitize a value parsed from an INPUT CSV to neutralize formula
 * injection attacks. Applied when importing untrusted CSV data into
 * the Knowledge Graph. Story 10.1 post-review W2 fix.
 *
 * PersonalFLOW itself does not render cell values as spreadsheet
 * formulas, so a malicious `=IMPORTXML(...)` cell in an imported CSV
 * does not directly exploit our app. The risk is downstream: if a
 * user later exports their contacts back to CSV (Story 10.2) and
 * opens the result in Excel/Google Sheets, the formula would fire.
 *
 * We fix this at IMPORT time rather than relying only on export-time
 * escaping because:
 *   1. Export-time `escapeCsvValue` only applies if the export code
 *      path remembers to call it — a future exporter that forgets
 *      the call reintroduces the vulnerability.
 *   2. The KG also feeds other surfaces (AI prompts, suggestion
 *      notifications, etc.) that may render unsanitized property
 *      text. Neutralizing at ingest hardens all of them at once.
 *
 * Mitigation strategy: prepend a single quote to any cell that
 * starts with `=`, `+`, `-`, or `@`. This matches the OWASP CSV
 * Injection cheatsheet recommendation and is the same strategy
 * `escapeCsvValue` uses on the output side. The quote is invisible
 * to most UIs that treat the value as plain text, but spreadsheet
 * applications interpret it as a literal string marker and skip
 * formula evaluation.
 *
 * Unlike `escapeCsvValue`, this function does NOT strip tab/CR — a
 * tab inside a parsed cell is legitimate content, not a formula
 * trigger at the receiving end.
 *
 * @param value - Cell value parsed from a CSV
 * @returns Sanitized value, safe to store in the Knowledge Graph
 */
export function sanitizeCsvInput(value: string): string {
  if (typeof value !== 'string' || value.length === 0) return value;
  if (/^[=+\-@]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Apply sanitizeCsvInput to every string value in a parsed CSV row.
 * Non-string values (null, number, boolean) pass through unchanged.
 * Returns a new object — does NOT mutate the input.
 *
 * Story 10.1 post-review W2 fix.
 */
export function sanitizeCsvRow(
  row: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(row)) {
    out[key] = sanitizeCsvInput(value);
  }
  return out;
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
