# CSV Import/Export - Bulk Contact Management

## Feature Overview

### Business Value
- **Purpose**: Enable bulk contact management through CSV import/export, facilitating migration from other CRMs and bulk data operations
- **User Problem**: Users need to migrate existing contact databases, perform bulk updates, and maintain backups without manual entry
- **Business Impact**: 
  - Reduce onboarding time for new users by 90% through bulk import
  - Enable seamless migration from Outlook, Gmail contacts, and HubSpot
  - Ensure GDPR compliance with complete data portability
  - Increase user retention by eliminating data lock-in concerns

### Feature Description
The CSV Import/Export feature provides a sophisticated yet user-friendly system for bulk contact operations. It features an intelligent, LLM-powered field mapping system that automatically recognizes fields from various CRM exports (Outlook, Gmail, HubSpot). The import wizard guides users through a step-by-step process with preview capabilities, comprehensive validation, and flexible duplicate handling using the same LLM deduplication engine as the Add Contact Modal.

The system processes imports in the background with real-time progress tracking, provides detailed row-by-row error reporting, and ensures data integrity through pre-import validation. Export functionality ensures GDPR compliance by allowing users to export their complete contact database in standard CSV format.

## Acceptance Criteria

### Functional Requirements
1. Support CSV files with multiple delimiters (comma, semicolon, tab, pipe)
2. Handle quoted fields and special characters in CSV files
3. Auto-detect field mappings using LLM analysis
4. Implement same LLM deduplication with options: Skip, Update, Create Duplicate, Merge
5. Auto-format phone numbers to E.164 during import
6. Validate email addresses with domain verification
7. Process imports in background with progress tracking
8. Provide row-by-row error reporting with ability to continue on error
9. Mandatory pre-import preview/dry run before actual import
10. Export all contacts with all fields in standard CSV format
11. Ensure GDPR compliance with audit trails and data portability
12. Support common CRM export formats (Outlook, Gmail, HubSpot)

### Non-Functional Requirements
1. Handle CSV files up to 50MB or 100,000 rows
2. Process 1,000 contacts per minute during import
3. Field mapping detection accuracy >90% for common formats
4. Complete export generation within 30 seconds for 50,000 contacts
5. Maintain system responsiveness during background processing
6. Store import history for 90 days
7. Support UTF-8, UTF-16, and ISO-8859-1 encodings

## User Personas

### Primary User: Migration Manager (Rebecca)
- **Goal**: Migrate entire contact database from HubSpot (5,000 contacts)
- **Pain Point**: Complex field mapping and fear of data loss during migration
- **Usage Pattern**: One-time bulk import, occasional exports for backup
- **Success Metric**: 100% of valid contacts imported with relationships intact

### Secondary User: Sales Operations (David)
- **Goal**: Regular bulk updates and contact list maintenance
- **Pain Point**: Updating multiple contacts requires individual edits
- **Usage Pattern**: Weekly imports for lead lists, monthly exports for reporting
- **Success Metric**: Process 500+ contacts in under 5 minutes with <2% error rate

### Tertiary User: Data Compliance Officer (Sarah)
- **Goal**: Ensure GDPR compliance and data portability
- **Pain Point**: Need audit trails and complete data export capabilities
- **Usage Pattern**: Quarterly exports for compliance, ad-hoc user data requests
- **Success Metric**: Complete data export available within 24 hours of request

## Feature: CSV Import

### Background
```gherkin
Background:
  Given I am logged into PersonalFlow CRM
  And I have access to the Contacts module
  And I am on the Contacts page
  And the CSV import feature is enabled
```

### Import Initiation

#### Scenario: Start CSV import from contacts page
```gherkin
Scenario: Initiate contact import process
  Given I am viewing my contacts list
  When I click the "Import" button in the toolbar
  Then I see the import modal with options:
    | Option | Description | Icon |
    | Import CSV | Import contacts from CSV file | 📁 |
    | Download Template | Get sample CSV template | 📥 |
    | View Import History | See previous imports | 📜 |
  When I click "Import CSV"
  Then the CSV Import Wizard opens
  And I see "Step 1 of 4: Upload File"
  And the wizard shows progress indicators for all steps
```

#### Scenario: Upload CSV file
```gherkin
Scenario: Successfully upload a CSV file
  Given I am on Step 1 of the import wizard
  When I see the file upload area
  Then it displays:
    """
    Upload your CSV file
    Supported formats: .csv, .txt
    Maximum size: 50MB
    
    Drag and drop or click to browse
    """
  When I click "Browse" and select "hubspot_contacts.csv" (2.3MB)
  Then I see file details:
    | Property | Value |
    | Filename | hubspot_contacts.csv |
    | Size | 2.3MB |
    | Detected encoding | UTF-8 |
    | Detected delimiter | Comma (,) |
    | Rows detected | 1,543 |
  And the "Next: Preview Data" button is enabled
```

### Delimiter and Format Detection

#### Scenario: Auto-detect CSV format
```gherkin
Scenario: Intelligently detect file format
  Given I upload a file with semicolon delimiters
  When the system analyzes the file
  Then it detects:
    | Property | Detected Value | Confidence |
    | Delimiter | Semicolon (;) | 98% |
    | Encoding | UTF-8 | 100% |
    | Has Headers | Yes | 100% |
    | Quote Character | Double (") | 95% |
  And I see "Format detected automatically"
  And I can manually adjust if needed:
    | Setting | Options |
    | Delimiter | Comma, Semicolon, Tab, Pipe, Custom |
    | Encoding | UTF-8, UTF-16, ISO-8859-1 |
    | First Row | Headers, Data |
```

#### Scenario: Handle complex CSV formats
```gherkin
Scenario: Parse CSV with quoted fields and special characters
  Given I have a CSV with content:
    """
    Name,Email,Company,Notes
    "Smith, John","john@example.com","ABC, Inc.","Met at conference
    Discussed partnership"
    "O'Brien, Mary","mary@test.com","Tech Corp","Interested in ""premium"" plan"
    """
  When the file is parsed
  Then the preview shows:
    | Name | Email | Company | Notes |
    | Smith, John | john@example.com | ABC, Inc. | Met at conference\nDiscussed partnership |
    | O'Brien, Mary | mary@test.com | Tech Corp | Interested in "premium" plan |
  And special characters are preserved correctly
```

### Field Mapping with LLM

#### Scenario: Auto-map fields using LLM
```gherkin
Scenario: Intelligent field mapping for HubSpot export
  Given I proceed to Step 2: Field Mapping
  And my CSV has headers:
    | CSV Header | Sample Data |
    | First Name | John |
    | Last Name | Smith |
    | Email Address | john@example.com |
    | Phone Number | +1-555-0123 |
    | Company Name | Acme Corp |
    | LinkedIn URL | linkedin.com/in/jsmith |
    | Lead Status | Qualified |
    | Contact Owner | Sarah Jones |
  When the LLM analyzes the headers and data
  Then it suggests mappings:
    | CSV Field | → | PersonalFlow Field | Confidence |
    | First Name | → | firstName | 100% |
    | Last Name | → | lastName | 100% |
    | Email Address | → | email (primary) | 98% |
    | Phone Number | → | phone (primary) | 95% |
    | Company Name | → | company | 97% |
    | LinkedIn URL | → | linkedinUrl | 99% |
    | Lead Status | → | tags | 85% |
    | Contact Owner | → | (not mapped) | - |
  And unmapped fields are highlighted in yellow
```

#### Scenario: Adjust field mappings manually
```gherkin
Scenario: Customize auto-detected mappings
  Given the LLM has suggested field mappings
  When I click on "Lead Status → tags"
  Then I see a dropdown with options:
    | PersonalFlow Field | Type |
    | firstName | Text |
    | lastName | Text |
    | email | Multi-value |
    | phone | Multi-value |
    | company | Relationship |
    | linkedinUrl | URL |
    | notes | Text Area |
    | tags | Multi-value |
    | (Create custom field) | - |
    | (Don't import) | - |
  When I select "(Create custom field)"
  Then I see a quick field creation form:
    | Field | Value |
    | Field Name | leadStatus |
    | Field Type | Single Select |
    | Options | Auto-detect from data |
  And the mapping updates accordingly
```

#### Scenario: Handle multi-value field mapping
```gherkin
Scenario: Map multiple email/phone columns
  Given my CSV has multiple contact columns:
    | Column | Sample |
    | Email | john@work.com |
    | Personal Email | john@gmail.com |
    | Mobile | +1-555-0111 |
    | Work Phone | +1-555-0222 |
  When the LLM detects these patterns
  Then it suggests:
    | CSV Field | → | PersonalFlow Field | Order |
    | Email | → | email | 1 (Primary) |
    | Personal Email | → | email | 2 |
    | Mobile | → | phone | 1 (Primary) |
    | Work Phone | → | phone | 2 |
  And I see a note: "Multiple values will be imported with order preserved"
```

### Preview and Validation

#### Scenario: Preview import data
```gherkin
Scenario: Review data before import
  Given I proceed to Step 3: Preview & Validate
  When the preview loads
  Then I see a data table showing:
    | Status | First Name | Last Name | Email | Validation |
    | ✅ | John | Smith | john@example.com | Valid |
    | ⚠️ | Jane | Doe | jane@invalid | Invalid email |
    | ✅ | Bob | Johnson | bob@test.com | Valid |
    | 🔄 | John | Smith | j.smith@example.com | Possible duplicate |
  And summary statistics show:
    """
    Total rows: 1,543
    ✅ Valid: 1,420 (92%)
    ⚠️ Warnings: 98 (6%)
    ❌ Errors: 25 (2%)
    🔄 Possible duplicates: 187
    """
  And I can filter by status:
    | Filter | Count |
    | Show all | 1,543 |
    | Valid only | 1,420 |
    | With issues | 123 |
    | Duplicates | 187 |
```

#### Scenario: Validate email and phone formats
```gherkin
Scenario: Real-time validation during preview
  Given the preview shows validation issues
  When I click on a row with "Invalid email"
  Then I see detailed validation:
    """
    Row 45: Jane Doe
    
    ❌ Email: jane@invalid
       Invalid domain format
       Suggestion: jane@invalid.com
    
    ⚠️ Phone: 555-0123
       Missing country code
       Will format as: +1-555-0123
    
    [Apply Suggestion] [Edit] [Skip Row]
    """
  When I click "Apply Suggestion"
  Then the email updates to "jane@invalid.com"
  And validation re-runs showing "✅ Valid"
```

### Duplicate Detection

#### Scenario: LLM-powered duplicate detection
```gherkin
Scenario: Identify duplicates during preview
  Given I have existing contacts:
    | Name | Email | Phone |
    | John Smith | john@company.com | +1-555-0100 |
  And my import contains:
    | Name | Email | Phone |
    | J. Smith | jsmith@company.com | 555-0100 |
    | Jonathan Smith | john.smith@company.com | +1-555-0100 |
  When the LLM analyzes for duplicates
  Then the preview shows:
    """
    🔄 Potential Duplicates Found (2)
    
    Import Row 15: J. Smith
    Matches: John Smith (85% confidence)
    - Similar name
    - Same phone number
    - Same email domain
    
    Import Row 27: Jonathan Smith  
    Matches: John Smith (92% confidence)
    - Name variation detected
    - Matching phone
    - Similar email pattern
    """
  And each duplicate row has actions:
    | Action | Result |
    | Skip | Don't import this row |
    | Update | Update existing contact |
    | Merge | Combine information |
    | Create New | Import as separate contact |
```

#### Scenario: Bulk duplicate handling
```gherkin
Scenario: Set duplicate handling strategy
  Given 187 potential duplicates are detected
  When I see the duplicate handling options
  Then I can choose a global strategy:
    """
    How should duplicates be handled?
    
    ○ Skip all duplicates (recommended)
    ○ Update existing contacts
    ○ Merge information
    ○ Create as new contacts
    ○ Review each manually
    
    [Apply to all 187] [Review individually]
    """
  When I select "Merge information" and click "Apply to all"
  Then I see merge preview:
    | Existing | Import | Result |
    | john@old.com | john@new.com | Both emails kept |
    | (empty) | Marketing Manager | Title added |
    | Acme Corp | Acme Corporation | Updated name |
  And merge rules are shown:
    """
    ✓ Add new information
    ✓ Update empty fields
    ✓ Keep all emails/phones
    ✗ Don't override existing data
    """
```

### Import Execution

#### Scenario: Start import process
```gherkin
Scenario: Execute import with confirmation
  Given I've completed field mapping and validation
  And I'm on Step 4: Import Summary
  When I see the final summary:
    """
    Ready to Import
    
    File: hubspot_contacts.csv
    Total Contacts: 1,543
    
    Import Actions:
    • New contacts: 1,356
    • Updates: 142
    • Merges: 45
    • Skipped: 0
    
    Estimated time: 2 minutes
    
    ⚠️ This action cannot be undone
    """
  And I check "I understand this action cannot be undone"
  When I click "Start Import"
  Then the import begins in background
  And I see: "Import started. You can close this window."
  And I'm redirected to contacts list
  And a progress banner appears at the top
```

#### Scenario: Monitor import progress
```gherkin
Scenario: Track background import progress
  Given an import is in progress
  When I see the progress banner
  Then it shows:
    """
    Importing contacts... 
    ▓▓▓▓▓▓▓░░░ 743/1,543 (48%)
    Time remaining: ~1 minute
    
    [Pause] [View Details] [✕]
    """
  When I click "View Details"
  Then a modal shows:
    | Metric | Value |
    | Started | 2 minutes ago |
    | Processed | 743 |
    | Successful | 741 |
    | Errors | 2 |
    | Rate | 371 contacts/min |
  And I see a live log:
    """
    ✅ Row 741: John Smith - Created
    ✅ Row 742: Jane Doe - Merged
    ❌ Row 743: Invalid - Missing required field
    ✅ Row 744: Bob Wilson - Created
    """
```

### Error Handling

#### Scenario: Handle import errors gracefully
```gherkin
Scenario: Continue import despite errors
  Given import encounters errors
  When row 523 has missing required field "lastName"
  Then the error is logged:
    """
    ❌ Row 523: Import failed
    Missing required field: lastName
    Data: {firstName: "John", email: "john@test.com"}
    """
  But the import continues
  And error count increments
  When import completes
  Then I see summary:
    """
    Import Complete
    
    ✅ Successfully imported: 1,518 contacts
    ❌ Failed: 25 contacts
    
    Duration: 2 minutes 14 seconds
    
    [Download Error Report] [View Imported] [Close]
    """
```

#### Scenario: Download error report
```gherkin
Scenario: Get detailed error report
  Given import completed with errors
  When I click "Download Error Report"
  Then a CSV file downloads containing:
    | Row | First Name | Last Name | Email | Error | Suggestion |
    | 523 | John | (empty) | john@test.com | Missing required field: lastName | Add last name |
    | 892 | Jane | Doe | invalid-email | Invalid email format | Check email |
    | 1001 | "" | Smith | bob@test.com | Missing required field: firstName | Add first name |
  And the file is named: "import_errors_2025_01_27_143022.csv"
```

### Import History

#### Scenario: View import history
```gherkin
Scenario: Access previous imports
  Given I click "View Import History"
  When the history modal opens
  Then I see a table of past imports:
    | Date | File | Total | Imported | Errors | Status | Actions |
    | 2025-01-27 14:30 | hubspot_contacts.csv | 1,543 | 1,518 | 25 | ✅ Complete | [Details] [Revert] |
    | 2025-01-20 09:15 | outlook_export.csv | 892 | 890 | 2 | ✅ Complete | [Details] |
    | 2025-01-15 16:22 | gmail_contacts.csv | 445 | 0 | 445 | ❌ Failed | [Details] [Retry] |
  When I click "Details" for the HubSpot import
  Then I see:
    """
    Import Details
    
    File: hubspot_contacts.csv
    Started: Jan 27, 2025 2:30 PM
    Duration: 2m 14s
    
    Results:
    • Created: 1,376 contacts
    • Updated: 142 contacts
    • Errors: 25 contacts
    
    Field Mappings:
    CSV Field → PersonalFlow Field
    First Name → firstName
    Last Name → lastName
    ...
    
    [Download Error Report] [Download Success Report]
    """
```

## Feature: CSV Export

### Export Initiation

#### Scenario: Start export from contacts page
```gherkin
Scenario: Initiate contact export
  Given I am viewing my contacts list
  And I have 3,847 total contacts
  When I click the "Export" button in the toolbar
  Then I see export options modal:
    """
    Export Contacts
    
    You have 3,847 contacts
    
    Export Options:
    ☑ Include all fields
    ☑ Include system fields (created, modified dates)
    ☑ Include empty fields
    ☐ Anonymize data (GDPR mode)
    
    Format: CSV (UTF-8)
    
    [Export All Contacts] [Cancel]
    """
```

#### Scenario: Configure export options
```gherkin
Scenario: Customize export settings
  Given the export modal is open
  When I expand "Advanced Options"
  Then I see additional settings:
    | Option | Description | Default |
    | Field delimiter | Comma, Semicolon, Tab | Comma |
    | Text qualifier | Double quote, Single quote | Double |
    | Line endings | Windows (CRLF), Unix (LF) | Windows |
    | Include headers | Column names in first row | Yes |
    | Date format | ISO, US, EU | ISO |
  And multi-value field options:
    | Option | Description |
    | Separate columns | email_1, email_2, etc. |
    | Combined field | Semicolon separated |
    | Primary only | Only first value |
  When I select "Separate columns"
  Then preview updates to show structure
```

### GDPR Compliance

#### Scenario: Export with GDPR anonymization
```gherkin
Scenario: Create GDPR-compliant export
  Given I check "Anonymize data (GDPR mode)"
  When a warning appears:
    """
    GDPR Export Mode
    
    This will:
    • Replace names with "Contact_####"
    • Hash email addresses
    • Remove phone numbers
    • Keep only year from dates
    • Preserve relationships and tags
    
    Use case: Analysis without PII
    
    [Continue] [Cancel]
    """
  And I click "Continue"
  Then the export includes:
    | Original | Anonymized |
    | John Smith | Contact_0001 |
    | john@example.com | 5d41402abc4b2a76b9719d911017c592 |
    | +1-555-0123 | [REDACTED] |
    | 2024-03-15 | 2024-01-01 |
  And audit log records: "GDPR export by user@example.com"
```

#### Scenario: Generate data portability report
```gherkin
Scenario: Create full data export for user request
  Given a user requests their complete data
  When I select "Data Portability Export"
  Then additional data is included:
    | Data Type | Included |
    | Contact records | Yes |
    | Interaction history | Yes |
    | Email metadata | Yes |
    | System logs | Yes (filtered) |
    | File attachments | Links only |
  And export includes README.txt:
    """
    PersonalFlow CRM Data Export
    Generated: 2025-01-27 14:45:00 UTC
    Requested by: admin@company.com
    
    Contents:
    - contacts.csv: All contact records
    - interactions.csv: Communication history
    - metadata.json: System information
    
    This export complies with GDPR Article 20
    """
```

### Export Processing

#### Scenario: Process large export
```gherkin
Scenario: Export large contact database
  Given I have 45,000 contacts to export
  When I click "Export All Contacts"
  Then I see:
    """
    Preparing Export
    
    Large export detected (45,000 contacts)
    This will be processed in the background
    
    You'll receive a notification when ready
    Estimated time: 2-3 minutes
    
    [Start Export] [Cancel]
    """
  When I click "Start Export"
  Then export begins in background
  And I see toast: "Export started. We'll notify you when complete."
  And can continue using the application
```

#### Scenario: Download completed export
```gherkin
Scenario: Retrieve processed export file
  Given export processing is complete
  When I receive notification: "Your export is ready"
  And I click the notification
  Then I see download modal:
    """
    Export Complete
    
    File: contacts_export_2025_01_27_144500.csv
    Size: 12.4 MB
    Contacts: 45,000
    Expires: In 24 hours
    
    [Download] [Delete] [Close]
    """
  When I click "Download"
  Then file downloads with structure:
    """
    firstName,lastName,email_1,email_2,phone_1,phone_2,company,linkedinUrl,...
    John,Smith,john@work.com,j.smith@personal.com,+1555123456,,Acme Corp,linkedin.com/in/jsmith,...
    Jane,Doe,jane@example.com,,+1555654321,+1555111222,Tech Inc,,...
    """
```

## Technical Implementation Notes

### Architecture
```typescript
// Import processor architecture
interface ImportProcessor {
  parseCSV(file: File, options: ParseOptions): Promise<ParsedData>;
  detectFormat(sample: string): FormatDetection;
  mapFields(headers: string[], llmService: LLMService): Promise<FieldMapping[]>;
  validateData(rows: any[], mappings: FieldMapping[]): ValidationResult[];
  detectDuplicates(rows: any[], existingContacts: Contact[]): DuplicateAnalysis;
  processImport(data: ImportData, options: ImportOptions): ImportJob;
}

// Background job processing
interface ImportJob {
  id: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  progress: number;
  totalRows: number;
  processedRows: number;
  errors: ImportError[];
  startTime: Date;
  estimatedCompletion: Date;
}

// LLM field mapping
interface LLMFieldMapper {
  analyzeHeaders(headers: string[], sampleData: any[]): Promise<{
    mappings: FieldMapping[];
    confidence: number;
    suggestions: string[];
  }>;
  
  detectCRMFormat(headers: string[]): 'hubspot' | 'salesforce' | 'outlook' | 'gmail' | 'unknown';
}
```

### CSV Parsing Strategy
```typescript
// Flexible delimiter detection
function detectDelimiter(sample: string): string {
  const delimiters = [',', ';', '\t', '|'];
  const scores = delimiters.map(d => ({
    delimiter: d,
    score: sample.split('\n')[0].split(d).length
  }));
  return scores.sort((a, b) => b.score - a.score)[0].delimiter;
}

// Handle various encodings
async function parseWithEncoding(file: File): Promise<string> {
  const encodings = ['UTF-8', 'UTF-16', 'ISO-8859-1'];
  for (const encoding of encodings) {
    try {
      return await file.text(encoding);
    } catch (e) {
      continue;
    }
  }
  throw new Error('Unable to detect file encoding');
}

// Streaming parser for large files
async function* parseCSVStream(file: File, options: ParseOptions) {
  const reader = file.stream().getReader();
  const decoder = new TextDecoder(options.encoding);
  let buffer = '';
  
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    
    for (const line of lines) {
      yield parseCSVLine(line, options);
    }
  }
}
```

### LLM Integration
```typescript
// Field mapping prompt template
const FIELD_MAPPING_PROMPT = `
Analyze these CSV headers and map them to CRM fields:

CSV Headers: {headers}
Sample Data: {sampleData}

Available CRM fields:
- firstName (required)
- lastName (required)  
- email (multi-value)
- phone (multi-value)
- company (relationship)
- linkedinUrl
- notes
- tags (multi-value)

Consider common CRM export formats from HubSpot, Salesforce, Outlook.
Return confidence score for each mapping.
`;

// Duplicate detection enhancement
const DUPLICATE_CHECK_PROMPT = `
Compare these contacts for duplicates:

Existing: {existingContact}
Import: {importContact}

Consider:
- Name variations (nicknames, initials)
- Phone format differences  
- Email patterns
- Company relationships

Return:
- Match confidence (0-100)
- Matching fields
- Merge recommendations
`;
```

### Performance Optimizations
1. **Chunked Processing**: Process imports in 100-row batches
2. **Worker Threads**: Use Web Workers for parsing and validation
3. **Indexed Lookups**: Index existing contacts for fast duplicate detection
4. **Streaming Exports**: Generate CSV exports using streams
5. **Caching**: Cache LLM field mapping results by header signature
6. **Progress Calculation**: Update every 10 rows to reduce overhead

### Data Validation
```typescript
// Email validation with DNS check option
async function validateEmail(email: string, checkDNS = true): Promise<ValidationResult> {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  
  if (!emailRegex.test(email)) {
    return { valid: false, error: 'Invalid email format' };
  }
  
  if (checkDNS) {
    const domain = email.split('@')[1];
    try {
      await checkDomainMX(domain);
    } catch (e) {
      return { valid: false, error: 'Domain not found' };
    }
  }
  
  return { valid: true };
}

// Phone formatting to E.164
function formatPhoneE164(phone: string, defaultCountry = 'US'): string {
  const cleaned = phone.replace(/\D/g, '');
  
  // Handle country code detection
  if (cleaned.length === 10) {
    return `+1${cleaned}`; // US/Canada
  } else if (cleaned.startsWith('1') && cleaned.length === 11) {
    return `+${cleaned}`;
  }
  
  // Use libphonenumber for complex cases
  return parsePhoneNumber(phone, defaultCountry).format('E.164');
}
```

## Testing Strategy

### Unit Tests
```typescript
describe('CSV Parser', () => {
  it('should detect delimiters correctly');
  it('should handle quoted fields with commas');
  it('should parse multi-line fields');
  it('should detect encoding automatically');
  it('should handle special characters');
});

describe('Field Mapper', () => {
  it('should map HubSpot format correctly');
  it('should map Outlook format correctly');
  it('should handle custom field names');
  it('should suggest appropriate mappings via LLM');
});

describe('Duplicate Detection', () => {
  it('should find exact email matches');
  it('should detect name variations');
  it('should handle phone format differences');
  it('should calculate confidence scores');
});
```

### Integration Tests
```typescript
describe('Import Flow', () => {
  it('should complete full import wizard');
  it('should handle validation errors gracefully');
  it('should process background import jobs');
  it('should generate accurate import reports');
  it('should rollback failed imports');
});

describe('Export Flow', () => {
  it('should export all contacts with all fields');
  it('should apply GDPR anonymization correctly');
  it('should handle large exports asynchronously');
  it('should generate valid CSV files');
});
```

### Performance Tests
```typescript
describe('Import Performance', () => {
  it('should import 1000 contacts in under 60 seconds');
  it('should handle 50MB files without crashing');
  it('should maintain UI responsiveness during import');
  it('should process validation in parallel');
});

describe('Export Performance', () => {
  it('should export 50000 contacts in under 30 seconds');
  it('should stream large exports efficiently');
  it('should not block UI during export generation');
});
```

## Monitoring and Analytics

### Key Metrics
1. **Import Success Rate**: % of rows successfully imported
2. **Field Mapping Accuracy**: % of correctly auto-mapped fields
3. **Duplicate Detection Rate**: % of actual duplicates caught
4. **Processing Speed**: Contacts per minute
5. **Error Categories**: Common validation failures
6. **Export Usage**: Frequency and size of exports
7. **GDPR Compliance**: Anonymized export requests

### Analytics Events
```typescript
// Import tracking
analytics.track('csv_import_started', {
  source_format: 'hubspot',
  total_rows: 1543,
  file_size_mb: 2.3
});

analytics.track('csv_import_completed', {
  duration_seconds: 134,
  successful_rows: 1518,
  error_rows: 25,
  duplicates_found: 187,
  mapping_accuracy: 0.92
});

// Export tracking
analytics.track('csv_export_requested', {
  total_contacts: 45000,
  gdpr_mode: false,
  include_all_fields: true
});

analytics.track('csv_export_completed', {
  file_size_mb: 12.4,
  duration_seconds: 28,
  format: 'csv_utf8'
});
```

### Success Indicators
- 95% successful import rate for valid data
- 90% field mapping accuracy for common formats
- <3% false positive duplicate detection
- 100% GDPR export compliance
- <5 minute processing for 10k contacts
- 80% user satisfaction with import wizard

## Security Considerations

### File Upload Security
- Validate file type and size before processing
- Scan for malicious content in CSV files
- Sanitize all imported data
- Prevent CSV injection attacks
- Use secure temporary storage
- Delete uploaded files after processing

### Data Privacy
- Audit log all import/export operations
- Encrypt files at rest and in transit
- Implement access controls for bulk operations
- Automatic cleanup of old import files
- Secure deletion of temporary data
- GDPR compliance for all exports

### Rate Limiting
- Limit import size per user per day
- Throttle concurrent import jobs
- Implement export quotas
- Monitor for abuse patterns
- Queue management for fair processing

## Future Enhancements

### Phase 2 (Q2 2025)
1. **Incremental Import**: Update only changed records
2. **Two-Way Sync**: Bidirectional updates with source
3. **API Import**: Direct connection to CRM APIs
4. **Custom Field Mapping**: Save mapping templates
5. **Scheduled Imports**: Automatic periodic imports

### Phase 3 (Q3 2025)
1. **Smart Deduplication**: ML-based duplicate detection
2. **Data Enrichment**: Auto-fill missing data
3. **Format Library**: Pre-built mappings for 20+ CRMs
4. **Bulk Operations**: Edit multiple contacts via CSV
5. **Version Control**: Track import history with rollback

### Phase 4 (Q4 2025)
1. **Real-time Sync**: Live updates from external sources
2. **Advanced Transforms**: Data manipulation during import
3. **Multi-format Support**: Excel, XML, JSON imports
4. **Team Collaboration**: Shared import configurations
5. **Compliance Suite**: SOC2, HIPAA export modes

## Glossary

- **E.164**: International phone format (+1234567890)
- **Delimiter**: Character separating CSV values
- **Field Mapping**: Matching CSV columns to CRM fields
- **Dry Run**: Preview without actual import
- **PII**: Personally Identifiable Information
- **GDPR Export**: Anonymized data for compliance
- **Multi-value Field**: Fields allowing multiple entries
- **Background Job**: Asynchronous processing task
- **Parse Error**: Failed to read CSV structure
- **Validation Error**: Data doesn't meet requirements

---

*Last Updated: January 2025*  
*Version: 1.0.0*  
*Status: Ready for Implementation*

## Change Log
- v1.0.0 (Jan 2025) - Initial specification created
