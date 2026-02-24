# Research: Bulk Contact Import from CSV

**Feature**: 001-csv-bulk-import
**Date**: 2025-11-04
**Status**: Complete

## Research Questions

1. Which CSV parsing library for large file handling with streaming?
2. Which email/phone validation approach for RFC 5322 compliance?
3. Which fuzzy string matching library for duplicate detection?
4. Best practices for batch processing in Electron?
5. Encoding detection approaches for UTF-8, ISO-8859-1, Windows-1252?

---

## 1. CSV Parsing Library Selection

### Decision: Papa Parse

**Rationale**:
- **Streaming support**: Can parse large files incrementally without loading entire file into memory
- **Auto-detection**: Automatically detects delimiters (comma, semicolon, tab) and headers
- **Encoding handling**: Works with multiple text encodings through TextDecoder API
- **Error handling**: Provides row-by-row error reporting with line numbers
- **Browser + Node.js**: Works in both Electron renderer and main process
- **Performance**: Can handle 50MB files efficiently with chunked reading
- **Popular**: 17K+ GitHub stars, actively maintained, extensive documentation

**Alternatives Considered**:
- **csv-parser**: Node.js streams only, doesn't work in renderer process
- **fast-csv**: Good performance but less auto-detection capability
- **csv-parse**: Part of csv ecosystem, more complex API, overkill for needs

**Implementation Pattern**:
```typescript
// Streaming parse in main process for large files
Papa.parse(fileStream, {
  header: true,
  dynamicTyping: false, // Keep as strings for validation
  skipEmptyLines: true,
  chunk: (results, parser) => {
    // Process batch of rows
    processBatch(results.data);
  },
  complete: () => {
    // Finalize import
  },
  error: (error) => {
    // Handle parsing errors
  }
});
```

---

## 2. Email and Phone Validation

### Decision: validator.js + libphonenumber-js

**Email Validation** - validator.js:
**Rationale**:
- **RFC 5322 compliant**: Validates against email standard
- **Lightweight**: 60KB minified, no dependencies
- **Comprehensive**: Includes email, URL, phone, credit card validation
- **Well-tested**: Used by millions of projects, mature library
- **Fast**: Pure JavaScript, synchronous validation

**Phone Validation** - libphonenumber-js:
**Rationale**:
- **E.164 normalization**: Converts phone numbers to international standard format
- **Format preservation**: Can store both normalized and display formats
- **Country detection**: Identifies country from phone number
- **Validation**: Checks if phone number is valid for detected country
- **Lightweight**: Optimized fork of Google's libphonenumber (3x smaller)

**Alternatives Considered**:
- **email-validator**: More basic, doesn't handle edge cases as well
- **google-libphonenumber**: Full version is 200KB+, overkill for needs
- **phone**: Less maintained, limited format support

**Implementation Pattern**:
```typescript
import validator from 'validator';
import { parsePhoneNumber } from 'libphonenumber-js';

// Email validation
function validateEmail(email: string): boolean {
  return validator.isEmail(email, {
    allow_utf8_local_part: true,
    require_tld: true
  });
}

// Phone validation with normalization
function validateAndNormalizePhone(phone: string): {
  isValid: boolean;
  normalized: string | null;
  display: string;
} {
  try {
    const phoneNumber = parsePhoneNumber(phone);
    return {
      isValid: phoneNumber.isValid(),
      normalized: phoneNumber.format('E.164'), // +15551234567
      display: phone // Keep original format
    };
  } catch (error) {
    return { isValid: false, normalized: null, display: phone };
  }
}
```

---

## 3. Fuzzy String Matching for Duplicate Detection

### Decision: fuzzball

**Rationale**:
- **Levenshtein distance**: Industry-standard algorithm for string similarity
- **Multiple algorithms**: Ratio, partial ratio, token sort ratio, token set ratio
- **Configurable thresholds**: Easy to tune (80% confidence threshold)
- **Fast**: Pure JavaScript implementation, optimized for performance
- **No dependencies**: Lightweight (20KB), self-contained
- **TypeScript support**: Built-in type definitions

**Alternatives Considered**:
- **string-similarity**: Less feature-rich, only does basic ratio
- **natural**: Full NLP library, overkill (includes tokenization, stemming, etc.)
- **fuse.js**: Designed for search, not direct string comparison

**Implementation Pattern**:
```typescript
import fuzz from 'fuzzball';

function findDuplicateByName(
  csvName: string,
  existingNames: string[],
  threshold: number = 80
): Array<{ name: string; confidence: number }> {
  return existingNames
    .map(existingName => ({
      name: existingName,
      confidence: fuzz.ratio(csvName.toLowerCase(), existingName.toLowerCase())
    }))
    .filter(match => match.confidence >= threshold)
    .sort((a, b) => b.confidence - a.confidence);
}

// Example: "John Smith" vs "Jon Smith" => 91% match
// Example: "John Smith" vs "Jane Doe" => 36% match (below threshold)
```

---

## 4. Batch Processing Best Practices in Electron

### Decision: Main Process with IPC Progress Updates

**Rationale**:
- **Main process isolation**: Heavy processing doesn't block renderer UI
- **Transaction support**: SQLite transactions only work properly in main process
- **Memory management**: Main process has full Node.js capabilities for large operations
- **Cancellation**: Can abort operations cleanly without corrupting UI state
- **Progress streaming**: Use IPC events to send progress updates to renderer

**Architecture**:
```
Renderer Process (UI)
  ↓ IPC Call: 'bulk-import:start'
Main Process (BulkImportService)
  → Parse CSV in chunks (100 rows per batch)
  → For each batch:
    1. Validate rows
    2. Detect duplicates
    3. Create entities in transaction
    4. Send progress IPC event: 'bulk-import:progress'
  → Send completion IPC event: 'bulk-import:complete'
Renderer Process
  ← Display progress updates in real-time
```

**Implementation Pattern**:
```typescript
// Main Process - BulkImportService
class BulkImportService {
  async importCSV(filePath: string, mapping: ColumnMapping): Promise<ImportResult> {
    const batchSize = 100;
    let processed = 0;
    let successful = 0;
    let errors = 0;

    await db.transaction(async (tx) => {
      for await (const batch of parseCsvInBatches(filePath, batchSize)) {
        // Validate batch
        const validated = await this.validateBatch(batch);

        // Create entities
        for (const row of validated.valid) {
          try {
            await this.createContactEntities(tx, row);
            successful++;
          } catch (error) {
            errors++;
          }
        }

        processed += batch.length;

        // Send progress event
        webContents.send('bulk-import:progress', {
          processed,
          successful,
          errors,
          percentage: (processed / total) * 100
        });

        // Check for cancellation
        if (this.isCancelled) {
          throw new Error('Import cancelled by user');
        }
      }
    });
  }
}

// Renderer Process - useCSVImport hook
function useCSVImport() {
  const [progress, setProgress] = useState<ImportProgress | null>(null);

  useEffect(() => {
    window.electron.ipcRenderer.on('bulk-import:progress', (event, data) => {
      setProgress(data);
    });

    return () => {
      window.electron.ipcRenderer.removeAllListeners('bulk-import:progress');
    };
  }, []);

  const startImport = async (filePath: string, mapping: ColumnMapping) => {
    return window.electron.ipcRenderer.invoke('bulk-import:start', {
      filePath,
      mapping
    });
  };

  return { progress, startImport };
}
```

**Key Best Practices**:
1. **Batch size 100**: Balances memory usage and UI update frequency
2. **Transactions**: Wrap each batch in transaction for atomicity
3. **Streaming IPC**: Use events for progress, invoke for start/complete
4. **Cancellation**: Check flag between batches, rollback gracefully
5. **Error isolation**: Continue processing on individual errors, collect in array

---

## 5. Encoding Detection

### Decision: chardet-js + TextDecoder fallback

**Rationale**:
- **BOM detection**: Check for UTF-8 BOM (EF BB BF), UTF-16 BOM first
- **chardet for complex cases**: Statistical detection when no BOM present
- **TextDecoder**: Native API for decoding once encoding identified
- **User override**: Provide encoding selector if detection confidence low
- **Pragmatic approach**: Handle 95% of cases automatically, allow manual for rest

**Implementation Pattern**:
```typescript
import chardet from 'chardet';

async function detectEncoding(filePath: string): Promise<{
  encoding: string;
  confidence: number;
}> {
  // Read first 1024 bytes for BOM and sampling
  const buffer = await fs.readFile(filePath, { encoding: null, flag: 'r' });
  const sample = buffer.slice(0, 1024);

  // Check for BOM
  if (sample[0] === 0xEF && sample[1] === 0xBB && sample[2] === 0xBF) {
    return { encoding: 'UTF-8', confidence: 100 };
  }
  if (sample[0] === 0xFF && sample[1] === 0xFE) {
    return { encoding: 'UTF-16LE', confidence: 100 };
  }
  if (sample[0] === 0xFE && sample[1] === 0xFF) {
    return { encoding: 'UTF-16BE', confidence: 100 };
  }

  // Use chardet for statistical detection
  const detected = chardet.detect(sample);
  return {
    encoding: detected || 'UTF-8', // Default to UTF-8 if uncertain
    confidence: detected === 'UTF-8' ? 90 : 70
  };
}

function decodeCSVContent(buffer: Buffer, encoding: string): string {
  const decoder = new TextDecoder(encoding);
  return decoder.decode(buffer);
}
```

**Alternatives Considered**:
- **jschardet**: Python port, less accurate for CSV files
- **iconv-lite**: Good but requires native modules (rebuild complexity)
- **Manual detection**: Too error-prone, statistical approach better

**User Experience**:
- If confidence > 85%: Auto-proceed with detected encoding
- If confidence < 85%: Show encoding selector with detected option pre-selected
- Always allow manual override in advanced settings

---

## Summary

### Technology Stack Decisions

| Component | Library | Rationale |
|-----------|---------|-----------|
| CSV Parsing | Papa Parse | Streaming support, auto-detection, browser + Node.js |
| Email Validation | validator.js | RFC 5322 compliant, lightweight, well-tested |
| Phone Validation | libphonenumber-js | E.164 normalization, format preservation |
| Fuzzy Matching | fuzzball | Levenshtein distance, configurable thresholds |
| Encoding Detection | chardet-js + TextDecoder | BOM detection + statistical fallback |

### Implementation Patterns

1. **Streaming Parse**: Process CSV in 100-row batches to maintain memory under 500MB
2. **Main Process**: Run import in main process, send IPC progress events to renderer
3. **Transactions**: Wrap each batch in SQLite transaction for atomicity
4. **Cancellation**: Check flag between batches, rollback gracefully
5. **Error Isolation**: Continue on individual errors, collect for report

### Performance Expectations

- **Throughput**: 100 contacts/second (batch processing with validation)
- **Memory**: <500MB for 50MB CSV files (streaming + batching)
- **UI Responsiveness**: Progress updates every 500ms (after each batch)
- **Large Files**: 50,000 contacts in ~8 minutes (realistic with validation + duplicate detection)

### Open Questions Resolved

✅ CSV parsing: Papa Parse for streaming and auto-detection
✅ Validation: validator.js (email) + libphonenumber-js (phone)
✅ Fuzzy matching: fuzzball with 80% threshold
✅ Batch processing: Main process with 100-row batches in transactions
✅ Encoding: chardet-js + BOM detection + user override option

### Next Steps

Phase 1: Generate data models and API contracts based on research decisions.
