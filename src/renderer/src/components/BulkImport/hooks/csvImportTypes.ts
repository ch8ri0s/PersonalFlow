// SPDX-License-Identifier: EUPL-1.2
/**
 * Shapes the CSV import wizard passes between its steps. A leaf module so
 * the wizard and its step hooks (`useCsvValidationStep`) can share them
 * without importing each other.
 */
export interface CsvImportSession {
  sessionId: string;
  filename: string;
  /** Data rows in the uploaded file (the CSV progress denominator). */
  totalRows: number;
  csvColumns: string[];
  previewRows: Array<Record<string, string>>;
  filePath?: string;
}

export interface CsvColumnMapping {
  csvColumnName: string;
  mappedToField: string | null;
  confidence: number;
  sampleValues: string[];
}

export interface CsvValidationError {
  rowNumber: number;
  fieldName: string;
  errorType: string;
  errorMessage: string;
}

export interface CsvValidationResult {
  sessionId: string;
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  errors: CsvValidationError[];
  validatedAt: string;
}
