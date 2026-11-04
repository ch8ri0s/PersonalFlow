// SPDX-License-Identifier: EUPL-1.2
/**
 * Bulk Import Types
 *
 * Type definitions for bulk contact import from CSV files
 * Feature: 001-csv-bulk-import
 */

// ============================================================================
// Import Session
// ============================================================================

export type ImportSessionStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'cancelled'
  | 'failed';

export interface ImportSession {
  id: string;
  filename: string;
  file_size: number;
  status: ImportSessionStatus;
  batch_id: string;
  total_rows: number;
  processed_rows: number;
  successful_rows: number;
  failed_rows: number;
  skipped_rows: number;
  started_at: string;
  completed_at: string | null;
  error_message: string | null;
  user_id: string;
}

// ============================================================================
// CSV Parsing
// ============================================================================

export type CSVDelimiter = ',' | ';' | '\t';

export interface CSVParseResult {
  session_id: string;
  filename: string;
  file_size: number;
  total_rows: number;
  preview_rows: Array<Record<string, string>>;
  detected_delimiter: CSVDelimiter;
  detected_encoding: string;
  has_header_row: boolean;
}

export interface CSVParseOptions {
  file_path: string;
  max_preview_rows?: number;
  detect_encoding?: boolean;
  detect_delimiter?: boolean;
}

// ============================================================================
// Column Mapping
// ============================================================================

export type PersonalFlowField =
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'phone'
  | 'company'
  | 'jobTitle'
  | 'notes'
  | 'tags';

/**
 * UI column-mapping values are camelCase (`PersonalFlowField`).
 * KG contact properties and import validators are snake_case
 * (`ContactImportData`). Convert at the mapping boundary so a
 * First Name / Last Name CSV is not rejected as "missing first_name".
 */
export const PERSONALFLOW_FIELD_TO_KG: Record<PersonalFlowField, string> = {
  firstName: 'first_name',
  lastName: 'last_name',
  email: 'email',
  phone: 'phone',
  company: 'company',
  jobTitle: 'job_title',
  notes: 'notes',
  tags: 'tags',
};

export function toKgImportField(field: string): string {
  if (Object.prototype.hasOwnProperty.call(PERSONALFLOW_FIELD_TO_KG, field)) {
    return PERSONALFLOW_FIELD_TO_KG[field as PersonalFlowField];
  }
  return field;
}

export function normalizeMappedContactData(
  data: Record<string, unknown>
): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    normalized[toKgImportField(key)] = value;
  }
  return normalized;
}

export interface ColumnMapping {
  csv_column_name: string;
  csv_column_index: number;
  mapped_to_field?: PersonalFlowField;
  is_primary?: boolean;
  skip_column?: boolean;
  confidence?: number;
  manually_adjusted?: boolean;
}

export interface ColumnMappingConfig {
  session_id: string;
  mappings: ColumnMapping[];
  delimiter: CSVDelimiter;
  has_header_row: boolean;
  encoding: string;
}

// ============================================================================
// Validation
// ============================================================================

export type ValidationErrorType =
  | 'missing_required'
  | 'invalid_format'
  | 'duplicate_in_csv';

export interface ValidationError {
  row_number: number;
  field_name: string;
  error_type: ValidationErrorType;
  error_message: string;
}

export interface ValidationResult {
  session_id: string;
  valid_count: number;
  error_count: number;
  duplicate_count: number;
  errors: ValidationError[];
  validated_at: string;
}

export interface PhoneValidationResult {
  is_valid: boolean;
  normalized: string | null;
  display: string;
  country_code?: string | null;
}

// ============================================================================
// Duplicate Detection
// ============================================================================

export type DuplicateHandlingMode = 'skip' | 'update' | 'create_anyway';

export interface DuplicateMatch {
  existing_contact_id: string;
  match_type: 'email_exact' | 'name_fuzzy';
  confidence: number;
  existing_data: Record<string, any>;
}

export interface DuplicateDetectionResult {
  csv_row_number: number;
  csv_data: Record<string, string>;
  matches: DuplicateMatch[];
  recommended_action: DuplicateHandlingMode;
}

// ============================================================================
// Import Execution
// ============================================================================

export interface ImportOptions {
  duplicate_handling: DuplicateHandlingMode;
  create_companies: boolean;
  validate_before_import: boolean;
}

export interface ImportProgress {
  session_id: string;
  processed: number;
  successful: number;
  failed: number;
  skipped: number;
  percentage: number;
  estimated_time_remaining: number;
  current_batch: number;
  total_batches: number;
}

export interface ImportSummary {
  session_id: string;
  status: ImportSessionStatus;
  total_rows: number;
  successful: number;
  failed: number;
  skipped: number;
  duration: number;
  error_message?: string;
}

export interface ImportErrorRecord {
  session_id: string;
  row_number: number;
  original_data: Record<string, string>;
  error_type: 'validation' | 'database' | 'duplicate' | 'unknown';
  error_message: string;
  error_details?: any;
  failed_at: string;
}

// ============================================================================
// Batch Processing
// ============================================================================

export interface BatchProcessingResult {
  batch_number: number;
  processed: number;
  successful: number;
  failed: number;
  errors: ImportErrorRecord[];
}

export interface ContactImportData {
  first_name: string;
  last_name?: string | null;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  job_title?: string | null;
  notes?: string | null;
  tags?: string[] | null;
}

// ============================================================================
// Import History
// ============================================================================

export interface ImportHistoryItem {
  session_id: string;
  filename: string;
  status: ImportSessionStatus;
  total_rows: number;
  successful_rows: number;
  failed_rows: number;
  started_at: string;
  completed_at: string | null;
}

export interface ImportHistoryQuery {
  limit?: number;
  offset?: number;
  user_id?: string;
}

// ============================================================================
// IPC Request/Response Types
// ============================================================================

export interface UploadCSVRequest {
  file_path: string;
}

export interface UploadCSVResponse {
  success: boolean;
  data?: CSVParseResult;
  error?: {
    code:
      | 'FILE_TOO_LARGE'
      | 'INVALID_FORMAT'
      | 'FILE_READ_ERROR'
      | 'ENCODING_ERROR';
    message: string;
  };
}

export interface ConfigureMappingRequest {
  session_id: string;
  mappings: ColumnMapping[];
}

export interface ConfigureMappingResponse {
  success: boolean;
  data?: {
    mapping_id: string;
    validation_warnings: Array<{
      type: 'NO_REQUIRED_FIELDS' | 'NO_EMAIL_MAPPED' | 'DUPLICATE_MAPPINGS';
      message: string;
    }>;
  };
  error?: {
    code: 'INVALID_SESSION' | 'INVALID_MAPPING' | 'MAPPING_ERROR';
    message: string;
  };
}

export interface ValidateRequest {
  session_id: string;
}

export interface ValidateResponse {
  success: boolean;
  data?: ValidationResult;
  error?: {
    code: 'INVALID_SESSION' | 'NO_MAPPING' | 'VALIDATION_ERROR';
    message: string;
  };
}

export interface StartImportRequest {
  session_id: string;
  options: ImportOptions;
}

export interface StartImportResponse {
  success: boolean;
  data?: {
    message: string;
  };
  error?: {
    code:
      | 'INVALID_SESSION'
      | 'NO_MAPPING'
      | 'VALIDATION_FAILED'
      | 'IMPORT_ERROR';
    message: string;
  };
}

export interface CancelImportRequest {
  session_id: string;
}

export interface CancelImportResponse {
  success: boolean;
  data?: {
    message: string;
    processed_count: number;
  };
  error?: {
    code: 'INVALID_SESSION' | 'NOT_RUNNING' | 'CANCEL_ERROR';
    message: string;
  };
}

export interface GetStatusRequest {
  session_id: string;
}

export interface GetStatusResponse {
  success: boolean;
  data?: ImportSession;
  error?: {
    code: 'INVALID_SESSION' | 'STATUS_ERROR';
    message: string;
  };
}

export interface DownloadErrorReportRequest {
  session_id: string;
  save_path: string;
}

export interface DownloadErrorReportResponse {
  success: boolean;
  data?: {
    file_path: string;
    error_count: number;
  };
  error?: {
    code: 'INVALID_SESSION' | 'NO_ERRORS' | 'FILE_WRITE_ERROR';
    message: string;
  };
}

export interface GetHistoryRequest {
  limit?: number;
  offset?: number;
}

export interface GetHistoryResponse {
  success: boolean;
  data?: {
    sessions: ImportHistoryItem[];
    total: number;
  };
  error?: {
    code: 'HISTORY_ERROR';
    message: string;
  };
}
