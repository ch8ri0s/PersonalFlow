# IPC Channel Contracts: Bulk Contact Import

**Feature**: 001-csv-bulk-import
**Date**: 2025-11-04
**Handler**: `bulkImportHandlers.ts`

## Channel Prefix

All bulk import IPC channels use the prefix: `bulk-import:`

---

## Request/Response Channels (invoke/handle)

### 1. `bulk-import:upload-csv`

**Purpose**: Upload and parse CSV file, return preview data

**Request** (from Renderer):
```typescript
{
  filePath: string;              // Absolute file path from file picker
}
```

**Response** (from Main):
```typescript
{
  success: boolean;
  data?: {
    sessionId: string;           // ImportSession entity ID
    filename: string;            // Original filename
    fileSize: number;            // File size in bytes
    totalRows: number;           // Total rows in CSV (excluding header)
    previewRows: Array<Record<string, string>>; // First 5 rows
    detectedDelimiter: ',' | ';' | '\t';
    detectedEncoding: string;    // 'UTF-8', 'ISO-8859-1', etc.
    hasHeaderRow: boolean;
  };
  error?: {
    code: 'FILE_TOO_LARGE' | 'INVALID_FORMAT' | 'FILE_READ_ERROR' | 'ENCODING_ERROR';
    message: string;
  };
}
```

**Validation Schema** (Zod):
```typescript
const UploadCSVRequestSchema = z.object({
  filePath: z.string().min(1),
});

const UploadCSVResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    sessionId: z.string(),
    filename: z.string(),
    fileSize: z.number().max(52_428_800), // 50MB
    totalRows: z.number().nonnegative(),
    previewRows: z.array(z.record(z.string())).max(5),
    detectedDelimiter: z.enum([',', ';', '\t']),
    detectedEncoding: z.string(),
    hasHeaderRow: z.boolean(),
  }).optional(),
  error: z.object({
    code: z.enum(['FILE_TOO_LARGE', 'INVALID_FORMAT', 'FILE_READ_ERROR', 'ENCODING_ERROR']),
    message: z.string(),
  }).optional(),
});
```

---

### 2. `bulk-import:configure-mapping`

**Purpose**: Set column mappings (auto-generated or user-adjusted)

**Request** (from Renderer):
```typescript
{
  sessionId: string;
  mappings: Array<{
    csvColumnName: string;
    csvColumnIndex: number;
    mappedToField: 'firstName' | 'lastName' | 'email' | 'phone' | 'company' | 'jobTitle' | 'notes' | 'tags';
    isPrimary?: boolean;         // For email/phone
    skipColumn?: boolean;
  }>;
}
```

**Response** (from Main):
```typescript
{
  success: boolean;
  data?: {
    mappingId: string;           // ColumnMapping entity ID
    validationWarnings: Array<{
      type: 'NO_REQUIRED_FIELDS' | 'NO_EMAIL_MAPPED' | 'DUPLICATE_MAPPINGS';
      message: string;
    }>;
  };
  error?: {
    code: 'INVALID_SESSION' | 'INVALID_MAPPING' | 'MAPPING_ERROR';
    message: string;
  };
}
```

**Validation Schema** (Zod):
```typescript
const ConfigureMappingRequestSchema = z.object({
  sessionId: z.string().uuid(),
  mappings: z.array(z.object({
    csvColumnName: z.string(),
    csvColumnIndex: z.number().nonnegative(),
    mappedToField: z.enum(['firstName', 'lastName', 'email', 'phone', 'company', 'jobTitle', 'notes', 'tags']).optional(),
    isPrimary: z.boolean().optional(),
    skipColumn: z.boolean().optional(),
  })).min(1),
});
```

---

### 3. `bulk-import:validate`

**Purpose**: Validate CSV data against mappings before import

**Request** (from Renderer):
```typescript
{
  sessionId: string;
}
```

**Response** (from Main):
```typescript
{
  success: boolean;
  data?: {
    validationId: string;        // ValidationResult entity ID
    validCount: number;
    errorCount: number;
    duplicateCount: number;
    errors: Array<{
      rowNumber: number;
      fieldName: string;
      errorType: 'missing_required' | 'invalid_format' | 'duplicate_in_csv';
      errorMessage: string;
    }>;
  };
  error?: {
    code: 'INVALID_SESSION' | 'NO_MAPPING' | 'VALIDATION_ERROR';
    message: string;
  };
}
```

---

### 4. `bulk-import:start`

**Purpose**: Start the import process

**Request** (from Renderer):
```typescript
{
  sessionId: string;
  options: {
    duplicateHandling: 'skip' | 'update' | 'create_anyway';
    createCompanies: boolean;    // Auto-create companies from email domains
    validateBeforeImport: boolean; // Re-validate before importing
  };
}
```

**Response** (from Main):
```typescript
{
  success: boolean;
  data?: {
    message: string;             // "Import started"
  };
  error?: {
    code: 'INVALID_SESSION' | 'NO_MAPPING' | 'VALIDATION_FAILED' | 'IMPORT_ERROR';
    message: string;
  };
}
```

**Validation Schema** (Zod):
```typescript
const StartImportRequestSchema = z.object({
  sessionId: z.string().uuid(),
  options: z.object({
    duplicateHandling: z.enum(['skip', 'update', 'create_anyway']),
    createCompanies: z.boolean(),
    validateBeforeImport: z.boolean(),
  }),
});
```

---

### 5. `bulk-import:cancel`

**Purpose**: Cancel an in-progress import

**Request** (from Renderer):
```typescript
{
  sessionId: string;
}
```

**Response** (from Main):
```typescript
{
  success: boolean;
  data?: {
    message: string;             // "Import cancelled"
    processedCount: number;      // Rows processed before cancellation
  };
  error?: {
    code: 'INVALID_SESSION' | 'NOT_RUNNING' | 'CANCEL_ERROR';
    message: string;
  };
}
```

---

### 6. `bulk-import:get-status`

**Purpose**: Get current status of an import session

**Request** (from Renderer):
```typescript
{
  sessionId: string;
}
```

**Response** (from Main):
```typescript
{
  success: boolean;
  data?: {
    sessionId: string;
    status: 'pending' | 'processing' | 'completed' | 'cancelled' | 'failed';
    totalRows: number;
    processedRows: number;
    successfulRows: number;
    failedRows: number;
    skippedRows: number;
    startedAt: string | null;    // ISO timestamp
    completedAt: string | null;  // ISO timestamp
    errorMessage: string | null;
  };
  error?: {
    code: 'INVALID_SESSION' | 'STATUS_ERROR';
    message: string;
  };
}
```

---

### 7. `bulk-import:download-error-report`

**Purpose**: Generate and download error report CSV

**Request** (from Renderer):
```typescript
{
  sessionId: string;
  savePath: string;              // Where to save the error report CSV
}
```

**Response** (from Main):
```typescript
{
  success: boolean;
  data?: {
    filePath: string;            // Path to generated error report
    errorCount: number;          // Number of errors in report
  };
  error?: {
    code: 'INVALID_SESSION' | 'NO_ERRORS' | 'FILE_WRITE_ERROR';
    message: string;
  };
}
```

---

### 8. `bulk-import:get-history`

**Purpose**: Get import history for current user

**Request** (from Renderer):
```typescript
{
  limit?: number;                // Max number of sessions to return (default: 50)
  offset?: number;               // Pagination offset (default: 0)
}
```

**Response** (from Main):
```typescript
{
  success: boolean;
  data?: {
    sessions: Array<{
      sessionId: string;
      filename: string;
      status: 'pending' | 'processing' | 'completed' | 'cancelled' | 'failed';
      totalRows: number;
      successfulRows: number;
      failedRows: number;
      startedAt: string;
      completedAt: string | null;
    }>;
    total: number;               // Total sessions for this user
  };
  error?: {
    code: 'HISTORY_ERROR';
    message: string;
  };
}
```

---

## Event Channels (send/on)

### 1. `bulk-import:progress`

**Purpose**: Send real-time progress updates during import

**Event Data** (Main → Renderer):
```typescript
{
  sessionId: string;
  processed: number;             // Total rows processed
  successful: number;            // Successfully imported
  failed: number;                // Failed imports
  skipped: number;               // Skipped duplicates
  percentage: number;            // 0-100
  estimatedTimeRemaining: number; // Seconds remaining (estimate)
  currentBatch: number;          // Current batch number
  totalBatches: number;          // Total number of batches
}
```

**Usage** (Renderer):
```typescript
window.electron.ipcRenderer.on('bulk-import:progress', (event, data) => {
  console.log(`Progress: ${data.percentage}%`);
  updateProgressBar(data);
});
```

---

### 2. `bulk-import:complete`

**Purpose**: Notify when import completes (success or failure)

**Event Data** (Main → Renderer):
```typescript
{
  sessionId: string;
  status: 'completed' | 'failed';
  summary: {
    totalRows: number;
    successful: number;
    failed: number;
    skipped: number;
    duration: number;            // Import duration in seconds
  };
  errorMessage?: string;         // If status === 'failed'
}
```

**Usage** (Renderer):
```typescript
window.electron.ipcRenderer.on('bulk-import:complete', (event, data) => {
  if (data.status === 'completed') {
    showSuccessMessage(`Imported ${data.summary.successful} contacts`);
  } else {
    showErrorMessage(data.errorMessage);
  }
});
```

---

### 3. `bulk-import:error`

**Purpose**: Send critical errors during import

**Event Data** (Main → Renderer):
```typescript
{
  sessionId: string;
  errorType: 'DATABASE_ERROR' | 'FILE_SYSTEM_ERROR' | 'MEMORY_ERROR' | 'UNKNOWN_ERROR';
  errorMessage: string;
  errorDetails?: any;
  canRetry: boolean;
}
```

**Usage** (Renderer):
```typescript
window.electron.ipcRenderer.on('bulk-import:error', (event, data) => {
  showErrorDialog({
    title: 'Import Error',
    message: data.errorMessage,
    canRetry: data.canRetry,
  });
});
```

---

## Error Codes Reference

### Upload Errors
- `FILE_TOO_LARGE`: File exceeds 50MB limit
- `INVALID_FORMAT`: File is not a valid CSV
- `FILE_READ_ERROR`: Cannot read file from disk
- `ENCODING_ERROR`: Cannot detect or decode file encoding

### Mapping Errors
- `INVALID_SESSION`: Session ID doesn't exist or expired
- `INVALID_MAPPING`: Mapping configuration is invalid
- `NO_REQUIRED_FIELDS`: No firstName, lastName, or email mapped

### Validation Errors
- `NO_MAPPING`: No column mapping configured for session
- `VALIDATION_ERROR`: Validation process failed

### Import Errors
- `VALIDATION_FAILED`: Pre-import validation found too many errors
- `IMPORT_ERROR`: General import process error
- `DATABASE_ERROR`: Database write error
- `MEMORY_ERROR`: Out of memory during import
- `NOT_RUNNING`: Attempted to cancel non-running import

---

## IPC Handler Implementation Pattern

```typescript
// bulkImportHandlers.ts
import { ipcMain, IpcMainInvokeEvent } from 'electron';
import { BulkImportService } from '@/services/kg/workflows/BulkImportService';
import { z } from 'zod';

export function registerBulkImportHandlers(
  bulkImportService: BulkImportService
) {
  // Upload CSV
  ipcMain.handle('bulk-import:upload-csv', async (
    event: IpcMainInvokeEvent,
    request: unknown
  ) => {
    const validated = UploadCSVRequestSchema.parse(request);
    return bulkImportService.uploadCSV(validated.filePath);
  });

  // Configure mapping
  ipcMain.handle('bulk-import:configure-mapping', async (
    event: IpcMainInvokeEvent,
    request: unknown
  ) => {
    const validated = ConfigureMappingRequestSchema.parse(request);
    return bulkImportService.configureMapping(
      validated.sessionId,
      validated.mappings
    );
  });

  // Start import
  ipcMain.handle('bulk-import:start', async (
    event: IpcMainInvokeEvent,
    request: unknown
  ) => {
    const validated = StartImportRequestSchema.parse(request);
    return bulkImportService.startImport(
      validated.sessionId,
      validated.options,
      event.sender // For progress events
    );
  });

  // Additional handlers...
}
```

---

## Frontend Hook Pattern

```typescript
// useCSVImport.ts
import { useState, useEffect, useCallback } from 'react';

export function useCSVImport() {
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  useEffect(() => {
    const handleProgress = (event: any, data: ImportProgress) => {
      setProgress(data);
    };

    const handleComplete = (event: any, data: ImportComplete) => {
      setIsImporting(false);
      setProgress(null);
      // Handle completion...
    };

    window.electron.ipcRenderer.on('bulk-import:progress', handleProgress);
    window.electron.ipcRenderer.on('bulk-import:complete', handleComplete);

    return () => {
      window.electron.ipcRenderer.removeAllListeners('bulk-import:progress');
      window.electron.ipcRenderer.removeAllListeners('bulk-import:complete');
    };
  }, []);

  const uploadCSV = useCallback(async (filePath: string) => {
    return window.electron.ipcRenderer.invoke('bulk-import:upload-csv', {
      filePath,
    });
  }, []);

  const startImport = useCallback(async (
    sessionId: string,
    options: ImportOptions
  ) => {
    setIsImporting(true);
    return window.electron.ipcRenderer.invoke('bulk-import:start', {
      sessionId,
      options,
    });
  }, []);

  return {
    progress,
    isImporting,
    uploadCSV,
    startImport,
  };
}
```

---

## Testing Contracts

### Unit Test Example

```typescript
// bulkImportHandlers.test.ts
describe('bulk-import:upload-csv', () => {
  it('should validate request schema', async () => {
    await expect(
      UploadCSVRequestSchema.parse({})
    ).rejects.toThrow();

    await expect(
      UploadCSVRequestSchema.parse({ filePath: '' })
    ).rejects.toThrow();

    const valid = UploadCSVRequestSchema.parse({
      filePath: '/path/to/file.csv'
    });
    expect(valid.filePath).toBe('/path/to/file.csv');
  });

  it('should handle file too large error', async () => {
    const response = await ipcRenderer.invoke('bulk-import:upload-csv', {
      filePath: '/path/to/huge-file.csv'
    });

    expect(response.success).toBe(false);
    expect(response.error?.code).toBe('FILE_TOO_LARGE');
  });
});
```

---

## Summary

This IPC contract defines 8 request/response channels and 3 event channels for bulk CSV import functionality. All channels follow PersonalFlow's unified handler pattern with:

1. **Zod validation**: All requests validated with schemas
2. **ServiceResult pattern**: Consistent success/error response structure
3. **Type safety**: Full TypeScript types for all payloads
4. **Event-driven progress**: Real-time updates via IPC events
5. **Error handling**: Comprehensive error codes and messages

The contract ensures type safety between Electron main and renderer processes while maintaining PersonalFlow's architectural standards.
