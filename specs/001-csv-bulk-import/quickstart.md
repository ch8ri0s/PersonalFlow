# Quickstart: Bulk Contact Import from CSV

**Feature**: 001-csv-bulk-import
**Date**: 2025-11-04
**For**: Developers implementing the bulk CSV import feature

## Prerequisites

Before starting implementation:

1. ✅ **Read the specification**: [spec.md](./spec.md)
2. ✅ **Review research decisions**: [research.md](./research.md)
3. ✅ **Understand data model**: [data-model.md](./data-model.md)
4. ✅ **Review IPC contracts**: [contracts/ipc-channels.md](./contracts/ipc-channels.md)
5. ✅ **Familiarize with PersonalFlow constitution**: `/.specify/memory/constitution.md`

## Development Environment Setup

```bash
# Ensure you're on the feature branch
git checkout 001-csv-bulk-import

# Install dependencies (if needed)
npm install

# Install new dependencies for CSV import
npm install papaparse validator libphonenumber-js fuzzball chardet
npm install --save-dev @types/papaparse @types/validator
```

---

## Implementation Order (Follow User Story Priorities)

### Phase 1: MVP (P1 Stories - Critical Path)

**Estimated Time**: 3-4 days

#### Day 1: File Upload and Parsing (US1)

**Goal**: Users can upload CSV files and see preview

**Tasks**:
1. Create `CSVParserService.ts`
   - Implement `parseCSVFile()` with Papa Parse
   - Add encoding detection with chardet
   - Add delimiter auto-detection
   - Return preview (first 5 rows)
2. Create `bulkImportHandlers.ts`
   - Register `bulk-import:upload-csv` handler
   - Add Zod validation schema
3. Create `CSVUploadZone.tsx`
   - Drag-drop file upload UI
   - File validation (size, format)
   - Preview display

**Test**:
```typescript
// CSVParserService.test.ts
describe('CSVParserService', () => {
  it('should parse valid CSV and return preview', async () => {
    const result = await parser.parseCSVFile('/path/to/test.csv');
    expect(result.previewRows).toHaveLength(5);
    expect(result.detectedDelimiter).toBe(',');
  });

  it('should reject files over 50MB', async () => {
    await expect(
      parser.parseCSVFile('/path/to/huge.csv')
    ).rejects.toThrow('FILE_TOO_LARGE');
  });
});
```

**Verify**: Upload a CSV file and see preview in UI (no import yet)

---

#### Day 2: Column Mapping (US2)

**Goal**: Auto-detect and allow manual adjustment of column mappings

**Tasks**:
1. Create `ColumnMappingService.ts`
   - Implement `autoDetectMappings()` with fuzzy matching
   - Support manual mapping overrides
   - Validate mapping configuration
2. Add `bulk-import:configure-mapping` handler
3. Create `ColumnMappingInterface.tsx`
   - Display CSV columns with dropdowns
   - Show confidence indicators
   - Allow "Do not import" option
   - Real-time preview updates

**Test**:
```typescript
// ColumnMappingService.test.ts
describe('ColumnMappingService', () => {
  it('should auto-detect standard column names', () => {
    const mappings = mapper.autoDetectMappings([
      'First Name', 'Last Name', 'Email Address'
    ]);
    expect(mappings[0]).toMatchObject({
      csvColumnName: 'First Name',
      mappedToField: 'firstName',
      confidence: 95
    });
  });

  it('should validate required field mappings', () => {
    const mappings = [{ csvColumnName: 'Notes', mappedToField: 'notes' }];
    expect(() => mapper.validateMappings(mappings))
      .toThrow('NO_REQUIRED_FIELDS');
  });
});
```

**Verify**: Mapping interface shows correct auto-detected mappings

---

#### Day 3: Validation (US3)

**Goal**: Validate all CSV data before import

**Tasks**:
1. Create `ValidationService.ts`
   - Implement email validation (validator.js)
   - Implement phone validation (libphonenumber-js)
   - Detect duplicates within CSV
   - Generate validation report
2. Add `bulk-import:validate` handler
3. Create `ValidationResults.tsx`
   - Display valid/error counts
   - Show error list with row numbers
   - Download error report button

**Test**:
```typescript
// ValidationService.test.ts
describe('ValidationService', () => {
  it('should validate email formats', () => {
    expect(validator.validateEmail('test@example.com')).toBe(true);
    expect(validator.validateEmail('invalid@')).toBe(false);
  });

  it('should normalize phone numbers', () => {
    const result = validator.validatePhone('+1 (555) 123-4567');
    expect(result.normalized).toBe('+15551234567');
    expect(result.display).toBe('+1 (555) 123-4567');
  });

  it('should detect duplicate emails in CSV', () => {
    const rows = [
      { email: 'john@example.com' },
      { email: 'jane@example.com' },
      { email: 'john@example.com' }, // Duplicate
    ];
    const duplicates = validator.findDuplicatesInCSV(rows);
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0].rowNumbers).toEqual([1, 3]);
  });
});
```

**Verify**: Validation catches errors and generates downloadable report

---

#### Day 4: Import Execution (Connect to Knowledge Graph)

**Goal**: Import contacts into Knowledge Graph with proper entities/relationships

**Tasks**:
1. Create `BulkImportService.ts`
   - Implement batch processing (100 rows per batch)
   - Create Contact entities via EntityRepository
   - Create Email entities + has_email relations
   - Create Phone entities + has_phone relations
   - Create/link Company entities
   - Handle errors gracefully
2. Add `bulk-import:start` handler
3. Create `ImportProgress.tsx`
   - Progress bar with percentage
   - Real-time counts (imported, errors, skipped)
   - Cancel button
4. Create `ImportSummary.tsx`
   - Final statistics
   - Download error report
   - View imported contacts

**Test**:
```typescript
// BulkImportService.test.ts (Integration)
describe('BulkImportService', () => {
  let db: Database;
  let entityRepo: EntityRepository;
  let relationRepo: RelationRepository;
  let importService: BulkImportService;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    entityRepo = new EntityRepository(db);
    relationRepo = new RelationRepository(db);
    importService = new BulkImportService(entityRepo, relationRepo);
  });

  it('should import contacts and create relationships', async () => {
    const rows = [
      {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '+15551234567'
      }
    ];

    const result = await importService.importBatch(rows, 'session-123');

    expect(result.successful).toBe(1);

    // Verify Contact entity created
    const contacts = await entityRepo.findByType('Contact');
    expect(contacts).toHaveLength(1);
    expect(contacts[0].properties.first_name).toBe('John');

    // Verify Email entity and relationship created
    const emails = await entityRepo.findByType('Email');
    expect(emails).toHaveLength(1);

    const emailRelations = await relationRepo.findByType('has_email');
    expect(emailRelations).toHaveLength(1);
    expect(emailRelations[0].from_entity_id).toBe(contacts[0].id);
  });
});
```

**Verify**: Import creates entities and relationships in Knowledge Graph

---

### Phase 2: Enhanced Features (P2 Stories)

**Estimated Time**: 2-3 days

#### Day 5-6: Duplicate Detection (US4)

**Goal**: Detect and handle duplicates between CSV and existing contacts

**Tasks**:
1. Create `DuplicateDetectionService.ts`
   - Implement email-based exact matching
   - Implement fuzzy name matching (fuzzball)
   - Support three handling modes: skip, update, create anyway
2. Add duplicate detection to import flow
3. Create `DuplicateReview.tsx`
   - Side-by-side comparison UI
   - Confidence score display
   - Merge decision interface

**Test**:
```typescript
// DuplicateDetectionService.test.ts
describe('DuplicateDetectionService', () => {
  it('should find exact email matches', async () => {
    // Create existing contact
    await entityRepo.create({ type: 'Contact', ... });
    await entityRepo.create({ type: 'Email', name: 'john@example.com', ... });

    const duplicates = await detector.findDuplicatesByEmail('john@example.com');
    expect(duplicates).toHaveLength(1);
  });

  it('should find fuzzy name matches', () => {
    const existing = ['John Smith', 'Jane Doe'];
    const matches = detector.findDuplicatesByName('Jon Smith', existing, 80);

    expect(matches[0]).toMatchObject({
      name: 'John Smith',
      confidence: 91 // High similarity
    });
  });
});
```

**Verify**: Duplicate detection works with all three handling modes

---

#### Day 7: Progress Monitoring & Cancellation (US5)

**Goal**: Real-time progress updates with cancellation capability

**Tasks**:
1. Add progress event emission to BulkImportService
   - Send `bulk-import:progress` events after each batch
   - Calculate estimated time remaining
2. Add cancellation flag check between batches
3. Enhance `ImportProgress.tsx`
   - Display estimated time remaining
   - Show batch progress
   - Handle cancellation confirmation

**Test**:
```typescript
// Test cancellation
it('should cancel import cleanly', async () => {
  const rows = Array(1000).fill({
    first_name: 'Test',
    email: 'test@example.com'
  });

  const importPromise = importService.startImport(rows, 'session-123');

  // Cancel after 2 seconds
  setTimeout(() => {
    importService.cancelImport('session-123');
  }, 2000);

  const result = await importPromise;
  expect(result.status).toBe('cancelled');
  expect(result.successful).toBeGreaterThan(0);
  expect(result.successful).toBeLessThan(1000);
});
```

**Verify**: Progress updates smoothly, cancellation works without corrupting data

---

### Phase 3: Polish (P3 Stories)

**Estimated Time**: 1 day

#### Day 8: Import Summary & History (US6)

**Goal**: Post-import summary and import history tracking

**Tasks**:
1. Enhance `ImportSummary.tsx`
   - Visual breakdown (pie chart or bar chart)
   - Navigate to imported contacts (filtered view)
   - "Import Another File" workflow
2. Add `bulk-import:get-history` handler
3. Create import history page/component

**Verify**: Summary shows accurate statistics, history displays all imports

---

## Testing Strategy

### Unit Tests (Write First - TDD)

```bash
# Test services
tests/unit/services/kg/workflows/BulkImportService.test.ts
tests/unit/services/kg/workflows/CSVParserService.test.ts
tests/unit/services/kg/workflows/ColumnMappingService.test.ts
tests/unit/services/kg/workflows/ValidationService.test.ts
tests/unit/services/kg/workflows/DuplicateDetectionService.test.ts

# Test utils
tests/unit/utils/csvUtils.test.ts
tests/unit/utils/validationUtils.test.ts
```

**Run**: `npm test tests/unit/services/kg/workflows/`

### Integration Tests (Real Database)

```bash
tests/integration/kg/bulk-import.test.ts
tests/integration/kg/duplicate-detection.test.ts
```

**Run**: `npm test tests/integration/kg/bulk-import`

### E2E Tests (Playwright)

```bash
tests/e2e/import-workflow.spec.ts
```

**Run**: `npm run test:e2e`

---

## Common Patterns

### 1. Service Initialization

```typescript
// BulkImportService.ts
export class BulkImportService extends BaseService {
  constructor(
    db: DatabaseService,
    repositoryManager: RepositoryManager
  ) {
    super('BulkImportService', db, repositoryManager);
  }

  async initialize(): Promise<void> {
    // Any setup needed
  }
}
```

### 2. Entity Creation with Relationships

```typescript
// Create Contact entity
const contactEntity = await this.repositoryManager
  .getEntityRepository()
  .create({
    type: 'Contact',
    name: `${firstName} ${lastName}`,
    properties: {
      first_name: firstName,
      last_name: lastName,
      source: 'csv_import',
      batch_id: batchId,
      import_session_id: sessionId,
    }
  });

// Create Email entity
const emailEntity = await this.repositoryManager
  .getEntityRepository()
  .create({
    type: 'Email',
    name: emailAddress.toLowerCase(),
    properties: {
      address: emailAddress.toLowerCase(),
      source: 'csv_import',
      batch_id: batchId,
    }
  });

// Create relationship
await this.repositoryManager
  .getRelationRepository()
  .create({
    from_entity_id: contactEntity.id,
    to_entity_id: emailEntity.id,
    relation_type: 'has_email',
    properties: {
      is_primary: true,
      imported_from_csv: true,
    }
  });
```

### 3. IPC Handler with Validation

```typescript
// bulkImportHandlers.ts
ipcMain.handle('bulk-import:upload-csv', async (
  event: IpcMainInvokeEvent,
  request: unknown
) => {
  try {
    // Validate request
    const validated = UploadCSVRequestSchema.parse(request);

    // Call service
    const result = await bulkImportService.uploadCSV(validated.filePath);

    return {
      success: true,
      data: result
    };
  } catch (error) {
    return {
      success: false,
      error: {
        code: 'FILE_READ_ERROR',
        message: error.message
      }
    };
  }
});
```

### 4. React Hook for Import

```typescript
// useCSVImport.ts
export function useCSVImport() {
  const [progress, setProgress] = useState<ImportProgress | null>(null);

  useEffect(() => {
    window.electron.ipcRenderer.on('bulk-import:progress', (_, data) => {
      setProgress(data);
    });

    return () => {
      window.electron.ipcRenderer.removeAllListeners('bulk-import:progress');
    };
  }, []);

  const uploadCSV = useCallback(async (filePath: string) => {
    return window.electron.ipcRenderer.invoke('bulk-import:upload-csv', {
      filePath
    });
  }, []);

  return { progress, uploadCSV };
}
```

---

## Debugging Tips

### 1. Test CSV Files

Create test CSV files with various scenarios:

```csv
# test-valid.csv
First Name,Last Name,Email,Phone,Company
John,Doe,john@example.com,+15551234567,Acme Corp
Jane,Smith,jane@example.com,(555) 987-6543,Tech Inc

# test-invalid.csv
First Name,Last Name,Email,Phone
John,Doe,invalid-email,not-a-phone
,Smith,missing@firstName.com,
```

### 2. Enable Debug Logging

```typescript
// Add to service methods
this.logger.debug('Parsing CSV file', { filename, size });
```

### 3. Test with SQLite Inspector

```bash
# View created entities
sqlite3 ~/.personalflow/data.db "SELECT * FROM entities WHERE type='Contact' AND json_extract(properties, '$.source')='csv_import' LIMIT 10;"

# View relationships
sqlite3 ~/.personalflow/data.db "SELECT * FROM relations WHERE relation_type='has_email' LIMIT 10;"
```

---

## Performance Benchmarks

### Target Metrics

- **100 contacts/second** throughput
- **<2 minutes** for 1000 contacts
- **<500MB** memory usage for 50MB files
- **<1 second** progress updates

### How to Measure

```typescript
// BulkImportService.ts
const startTime = Date.now();
const startMemory = process.memoryUsage().heapUsed;

// ... import logic ...

const endTime = Date.now();
const endMemory = process.memoryUsage().heapUsed;

console.log(`Imported ${count} contacts in ${(endTime - startTime) / 1000}s`);
console.log(`Memory used: ${(endMemory - startMemory) / 1024 / 1024}MB`);
console.log(`Throughput: ${count / ((endTime - startTime) / 1000)} contacts/second`);
```

---

## Checklist Before Pull Request

- [ ] All unit tests pass (`npm test tests/unit/services/kg/workflows/`)
- [ ] Integration tests pass (`npm test tests/integration/kg/`)
- [ ] E2E tests pass (`npm run test:e2e`)
- [ ] TypeScript check passes (`npm run typecheck`)
- [ ] Linting passes (`npm run lint`)
- [ ] Constitution Check verified (all ✅)
- [ ] Performance benchmarks met
- [ ] Error handling tested (file size, invalid format, etc.)
- [ ] Memory usage validated (50MB CSV test)
- [ ] Documentation updated (if needed)

---

## Next Steps After Implementation

1. Run `/speckit.tasks` to generate detailed task list
2. Create pull request with description linking to spec
3. Request code review from team
4. Address review feedback
5. Merge to `dev` branch
6. Monitor for issues in staging environment

---

## Getting Help

- **Specification Questions**: Review [spec.md](./spec.md)
- **Technical Questions**: Check [research.md](./research.md) or [data-model.md](./data-model.md)
- **Architecture Questions**: Refer to `CLAUDE.md` and `/docs/02-epics/00-overview.md`
- **IPC Questions**: See [contracts/ipc-channels.md](./contracts/ipc-channels.md)
