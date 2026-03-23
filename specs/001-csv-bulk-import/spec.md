# Feature Specification: Bulk Contact Import from CSV

**Feature Branch**: `001-csv-bulk-import`
**Created**: 2025-11-04
**Status**: Draft
**Input**: User description: "add bulk contact import from CSV files"

## User Scenarios & Testing _(mandatory)_

### User Story 1 - CSV File Upload and Validation (Priority: P1)

As a **CRM Administrator** migrating from another CRM system, I need to upload a CSV file containing my contact list so that I can quickly populate PersonalFlow with my existing contacts without manual entry.

**Why this priority**: This is the foundational capability that enables all other import functionality. Without file upload, no import workflow can proceed.

**Independent Test**: Can be fully tested by uploading various CSV files (valid format, invalid format, oversized, empty) and verifying appropriate acceptance or rejection with clear error messages.

**Acceptance Scenarios**:

1. **Given** I have a valid CSV file with 500 contacts, **When** I drag and drop it onto the import interface, **Then** the system accepts the file, displays file name and size, and shows a preview of the first 5 rows within 2 seconds
2. **Given** I have a 60MB CSV file, **When** I attempt to upload it, **Then** the system rejects the file with message "File size exceeds 50MB limit. Please split your file or contact support."
3. **Given** I have a .xlsx Excel file, **When** I attempt to upload it, **Then** the system rejects it with message "Only CSV (.csv) files are supported. Please export your Excel file to CSV format."
4. **Given** I upload a CSV with UTF-8 encoded special characters (é, ñ, 中), **When** the file is processed, **Then** all characters display correctly in the preview

---

### User Story 2 - Automatic Column Mapping with Manual Override (Priority: P1)

As a **Data Migration Manager**, I need the system to automatically detect which CSV columns correspond to PersonalFlow contact fields, with the ability to manually adjust mappings, so that I don't have to manually configure every field mapping while maintaining control over data interpretation.

**Why this priority**: Column mapping is the critical bridge between external data formats and PersonalFlow's schema. Incorrect mappings lead to data corruption or import failure.

**Independent Test**: Upload a CSV with various column naming conventions (firstName vs First Name vs given_name) and verify auto-detection accuracy plus ability to manually correct any misidentified mappings.

**Acceptance Scenarios**:

1. **Given** my CSV has columns "First Name", "Last Name", "Email Address", **When** the system analyzes the file, **Then** it automatically maps these to firstName, lastName, and email with 95%+ confidence indicators
2. **Given** my CSV has a column named "Company Name" but the system incorrectly maps it to "lastName", **When** I click the mapping dropdown, **Then** I can manually change it to "company" and see the preview update immediately
3. **Given** my CSV has columns "Work Email" and "Personal Email", **When** I configure mappings, **Then** I can map both to email type, designate one as primary, and see both will be imported as separate email entities linked to each contact
4. **Given** my CSV has columns I don't want to import (e.g., "Internal ID", "Legacy System Code"), **When** I set their mapping to "Do not import", **Then** the preview confirms those columns will be skipped

---

### User Story 3 - Data Validation and Error Reporting (Priority: P1)

As a **Data Quality Manager**, I need the system to validate all contact data before import and provide a detailed error report for invalid records, so that I can fix data quality issues before they enter the CRM and understand exactly what needs correction.

**Why this priority**: Data quality is critical for CRM effectiveness. Importing invalid data leads to unusable contacts, failed communications, and loss of trust in the system.

**Independent Test**: Import a CSV with intentionally mixed valid/invalid data (malformed emails, missing required fields, invalid phone formats) and verify comprehensive validation with downloadable error report.

**Acceptance Scenarios**:

1. **Given** my CSV contains rows with invalid email formats (e.g., "john@", "mary.com", "bob@example"), **When** validation runs, **Then** the system identifies these rows by number, displays "Invalid email format" errors, and allows me to proceed with only valid rows
2. **Given** my CSV has 1000 rows but 50 are missing both firstName and email (required fields), **When** validation completes, **Then** I see "950 valid rows, 50 rows with errors" and can download a CSV containing the 50 problem rows with error descriptions in a new "Error" column
3. **Given** my CSV has phone numbers in various formats ("+1-555-123-4567", "(555) 123-4567", "555.123.4567"), **When** validation runs, **Then** all formats are accepted and normalized for storage while preserving display format
4. **Given** validation finds 20 contacts with duplicate email addresses within the CSV, **When** I review validation results, **Then** I see a "Duplicate emails detected" warning listing affected rows, with recommendation to resolve before import

---

### User Story 4 - Duplicate Detection and Merge Options (Priority: P2)

As a **CRM Administrator**, I need the system to detect potential duplicates between imported contacts and existing contacts, with options to skip, update, or merge, so that I avoid creating duplicate records while preserving the option to intentionally import similar contacts when appropriate.

**Why this priority**: Duplicate contacts are a major CRM pain point. However, this is P2 because the import can function without duplicate detection - users just get duplicates they need to manually clean up later.

**Independent Test**: Import a CSV where 30% of contacts match existing contacts by email, 20% match by name similarity (fuzzy), and verify appropriate duplicate warnings with all three handling options working correctly.

**Acceptance Scenarios**:

1. **Given** I'm importing a CSV with contact "john@acme.com" but this email already exists in PersonalFlow, **When** duplicate detection runs, **Then** I see "5 potential duplicates detected" with option to review each and choose: Skip (keep existing), Update (overwrite with CSV data), or Create Anyway (allow duplicate)
2. **Given** duplicate detection finds "John Smith" (existing) matches "Jon Smith" (CSV) with 85% name similarity but different emails, **When** I review this potential duplicate, **Then** I see side-by-side comparison of both records with confidence score and can choose to merge or treat as separate contacts
3. **Given** I select "Skip all duplicates" as my default handling option, **When** import runs, **Then** any detected duplicates are automatically skipped, the summary shows "47 duplicates skipped", and I can review which contacts were skipped
4. **Given** I choose "Update existing contacts" for duplicates, **When** import completes, **Then** existing contacts are updated with CSV data, update history is logged with "CSV Import" source, and previous values are preserved in audit trail

---

### User Story 5 - Batch Progress Monitoring with Cancellation (Priority: P2)

As a **Data Migration Manager** importing 5000+ contacts, I need to see real-time progress of the import operation with the ability to cancel if needed, so that I can monitor large imports don't hang the application and can stop if I notice incorrect configuration.

**Why this priority**: Large imports can take minutes. Without progress feedback, users assume the system is frozen. Cancellation prevents wasting time on incorrectly configured imports.

**Independent Test**: Import a 3000-row CSV and verify progress bar updates smoothly, time estimate is reasonably accurate (within 50%), and cancellation stops immediately without corrupting any already-imported data.

**Acceptance Scenarios**:

1. **Given** I start importing a CSV with 2500 contacts, **When** the import is processing, **Then** I see a progress bar showing "Processing contact 847 of 2500 (34%)", estimated time remaining "~3 minutes", and counts for "Imported: 820, Errors: 27"
2. **Given** an import is running, **When** I click the "Cancel Import" button and confirm, **Then** processing stops immediately, all successfully imported contacts remain in the system, the summary shows "Import cancelled after 634 contacts", and no partial/corrupted records exist
3. **Given** I'm importing 5000 contacts and the process encounters 15 database errors (e.g., deadlocks), **When** these errors occur, **Then** import continues processing remaining contacts, failed contacts are tracked, and the system shows "4985 processed, 4970 success, 15 errors"
4. **Given** import processing uses batches of 100 contacts, **When** each batch completes, **Then** progress updates within 500ms, the UI remains responsive, and I can navigate to other parts of the application while import continues in background

---

### User Story 6 - Import Summary and Post-Import Actions (Priority: P3)

As a **CRM User**, I need a comprehensive summary after import completes showing what was imported, what failed, and what was skipped, with easy access to view the newly imported contacts, so that I can verify the import was successful and take appropriate follow-up actions.

**Why this priority**: Post-import summary provides closure and verification but isn't critical for the core import operation. Users can verify imported contacts through the contact list even without a dedicated summary.

**Independent Test**: Complete an import with mixed results (successes, failures, duplicates skipped) and verify summary accurately reflects all outcomes with functioning navigation links to imported contacts and error reports.

**Acceptance Scenarios**:

1. **Given** import completes successfully with mixed results, **When** I view the summary screen, **Then** I see: "Import Complete - 847 contacts imported, 23 duplicates skipped, 12 errors, Time: 3m 47s" with visual breakdown (success: green 89%, skipped: yellow 2%, errors: red 1%)
2. **Given** the import summary shows 12 errors, **When** I click "Download Error Report", **Then** a CSV file downloads containing only the 12 failed rows with original data plus an "Error Reason" column explaining each failure
3. **Given** the summary shows 847 contacts were imported, **When** I click "View Imported Contacts", **Then** the contact list opens filtered to show only contacts from this import batch (tagged with batch ID and import timestamp)
4. **Given** I complete an import, **When** I want to perform another import immediately, **Then** I see a prominent "Import Another File" button that resets the wizard to the upload step

---

### User Story 7 - Import History and Batch Tracking (Priority: P3)

As a **CRM Administrator**, I need to view a history of all CSV imports with summary statistics and the ability to filter contacts by import batch, so that I can track data lineage and troubleshoot import issues.

**Why this priority**: Import history provides audit trail and data lineage but isn't required for core import functionality. Users can still use imported contacts without history tracking.

**Independent Test**: Complete multiple imports over several sessions and verify history displays all imports with accurate statistics, timestamps, and batch filtering works.

**Acceptance Scenarios**:

1. **Given** I have completed 5 CSV imports over the past week, **When** I navigate to import history, **Then** I see a list of all imports with: filename, timestamp, contact counts (imported/skipped/errors), and status
2. **Given** I'm viewing import history, **When** I click on a specific import batch, **Then** I can see detailed statistics and filter the contact list to show only contacts from that batch
3. **Given** I want to undo a recent import, **When** I select a batch and click "Delete imported contacts", **Then** all contacts from that batch are removed (with confirmation dialog)
4. **Given** an import failed partway through, **When** I view that import in history, **Then** I see which contacts were successfully imported and can retry the failed portion

---

### Edge Cases

- What happens when a CSV file has inconsistent column counts per row (e.g., row 1 has 10 columns, row 500 has 12 columns)?
  - System detects this during upload validation and either: (a) rejects file with "Inconsistent column count detected. Please fix CSV structure." or (b) handles gracefully by treating missing columns as empty values
- How does the system handle extremely large files (approaching the 50MB limit with 50,000+ contacts)?
  - System implements streaming/chunked file reading instead of loading entire file into memory
  - Progress bar shows file parsing progress separately from import progress
  - Memory usage remains stable throughout operation
- What happens if a user uploads a CSV with only header row and no data rows?
  - System validates during upload and shows "No data rows found. Please ensure your CSV contains contact data."
- How are CSV files with different text encodings (UTF-8, ISO-8859-1, Windows-1252) handled?
  - System auto-detects encoding using BOM or content analysis
  - If auto-detection fails, provides encoding selector in upload interface
  - Warns user if special characters may not display correctly with detected encoding
- What happens if the user closes the application or browser while a large import is running?
  - Import continues in background (Electron main process)
  - Resume capability when application reopens, showing "Import in progress: 1,247 of 5,000 contacts"
  - Option to cancel the resumed import if no longer needed

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: System MUST accept CSV files up to 50MB in size with .csv extension
- **FR-002**: System MUST auto-detect CSV delimiter (comma, semicolon, tab) and header row presence with 95%+ accuracy
- **FR-003**: System MUST provide column mapping interface allowing users to map CSV columns to PersonalFlow fields (firstName, lastName, email, phone, company, jobTitle, notes, tags)
- **FR-004**: System MUST support mapping multiple CSV columns to same field type (e.g., "Work Email" and "Personal Email" both map to email entities)
- **FR-005**: System MUST validate email addresses using RFC 5322 standard format validation
- **FR-006**: System MUST normalize phone numbers to E.164 format for storage while preserving user-entered display format
- **FR-007**: System MUST detect duplicate contacts within CSV file by email address (exact match) before import begins
- **FR-008**: System MUST detect potential duplicate contacts between CSV and existing contacts using email match (exact) and name similarity (fuzzy, >80% confidence threshold)
- **FR-009**: System MUST provide three duplicate handling options: Skip (keep existing), Update (overwrite with CSV data), Create Anyway (allow duplicate)
- **FR-010**: System MUST process imports in batches of 100 contacts to maintain UI responsiveness
- **FR-011**: System MUST show real-time progress including: percentage complete, contacts processed, successful imports, errors encountered, estimated time remaining
- **FR-012**: System MUST allow users to cancel import operation at any time without corrupting successfully imported contacts
- **FR-013**: System MUST generate downloadable error report (CSV format) containing failed rows with original data plus error descriptions
- **FR-014**: System MUST tag all imported contacts with batch ID and import timestamp for tracking
- **FR-015**: System MUST create Contact entities in Knowledge Graph for each imported contact
- **FR-016**: System MUST create Email entities and has_email relationships for each email address in imported data
- **FR-017**: System MUST create Phone entities and has_phone relationships for each phone number in imported data
- **FR-018**: System MUST create or link to Company entities when company data is present in CSV
- **FR-019**: System MUST process all import operations locally without sending data to external services
- **FR-020**: System MUST encrypt imported contact data using AES-256 before storage
- **FR-021**: System MUST securely delete temporary CSV files from disk after processing completes
- **FR-022**: System MUST store import history as ImportSession entities with filename, timestamp, status, and contact counts
- **FR-023**: System MUST support filtering contact list by import batch ID
- **FR-024**: System MUST support bulk deletion of contacts by import batch with confirmation dialog

### Key Entities

- **CSV Import Session**: Represents a single import operation with metadata (timestamp, filename, status, batch ID)
- **Import Validation Result**: Contains validation outcomes (valid count, error count, duplicate count, error details)
- **Column Mapping**: Defines the mapping between CSV column names and PersonalFlow field types with confidence scores
- **Import Error Record**: Individual error entry with row number, original data, error type, and error message
- **Contact** (Knowledge Graph Entity): Primary entity created for each imported contact with properties from CSV
- **Email** (Knowledge Graph Entity): Entity created for each email address with has_email relationship to Contact
- **Phone** (Knowledge Graph Entity): Entity created for each phone number with has_phone relationship to Contact
- **Company** (Knowledge Graph Entity): Entity created or linked when company information present in CSV

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Users can successfully import CSV files with 1000+ contacts in under 2 minutes (processing time)
- **SC-002**: System achieves 95%+ accuracy in automatic column mapping for common CSV formats (firstName, lastName, email, phone, company)
- **SC-003**: System handles CSV files up to 50MB (approximately 50,000 contacts) without application freeze or crash
- **SC-004**: Progress bar updates remain within 1 second of actual progress during import operations
- **SC-005**: Email validation catches 99%+ of malformed email addresses before import (based on RFC 5322 standard)
- **SC-006**: Duplicate detection identifies 95%+ of true duplicates using email matching and 80%+ using fuzzy name matching
- **SC-007**: Users can cancel import operations within 2 seconds of clicking cancel button
- **SC-008**: Error reports contain 100% of failed rows with actionable error descriptions
- **SC-009**: Import operations maintain memory usage under 500MB even for maximum-size files (50MB CSV)
- **SC-010**: Successfully imported contacts appear in contact list within 5 seconds of import completion
- **SC-011**: 90% of users complete their first CSV import without consulting documentation or support
- **SC-012**: Import error rate remains below 5% for well-formatted CSV files

## Assumptions

1. **CSV Format Standards**: Most CSV files follow common conventions (header row present, comma-delimited, quoted strings for values containing commas)
2. **Contact Data Structure**: CSV files contain standard contact fields - variations exist but firstName/lastName/email are nearly universal
3. **File Size Distribution**: 90% of imports will be under 10MB (10,000 contacts); 50MB limit handles edge cases
4. **Duplicate Tolerance**: Users prefer automatic duplicate detection over manual review for large imports
5. **Performance Expectations**: Users expect imports to process at roughly 1 second per 100 contacts (100 contacts/second throughput)
6. **Error Recovery**: Users prefer import to continue with partial success rather than fail completely on first error
7. **Data Privacy**: Users expect CSV data to be processed locally, consistent with PersonalFlow's privacy-first architecture
8. **Encoding Standards**: 95% of CSV files use UTF-8 encoding; system should handle UTF-8, ISO-8859-1, and Windows-1252
9. **Mapping Flexibility**: Users need ability to map same CSV column to multiple PersonalFlow fields (e.g., "Full Name" split to firstName + lastName)
10. **Post-Import Actions**: Users want to immediately view/verify imported contacts rather than wait for background processing to complete
