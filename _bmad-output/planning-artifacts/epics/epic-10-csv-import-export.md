---
epicNumber: 10
title: 'CSV Import/Export (Growth)'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 10: CSV Import/Export (Growth)

Users can import contacts from CSV files with intelligent field mapping and export contacts to CSV with configurable field selection.

**FRs covered:** FR49, FR50

### Story 10.1: Import Contacts from CSV

As a user,
I want to import contacts from a CSV file,
So that I can migrate from other CRMs or spreadsheets.

**Acceptance Criteria:**

**Given** I am in the import section
**When** I select "Import from CSV"
**Then** I can drag-and-drop or browse to select a CSV file

**Given** I select a CSV file
**When** the file is parsed
**Then** I see a field mapping interface
**And** columns are auto-matched to PersonalFlow fields where possible
**And** I can manually adjust mappings

**Given** I am mapping CSV columns
**When** I view the mapping interface
**Then** I see a preview of the first few rows with my mappings applied
**And** I can see which fields will be imported

**Given** I confirm the field mapping
**When** I click "Import"
**Then** contacts are created from the CSV data
**And** I see progress ("Importing 500 contacts...")
**And** company relationships are created where company column exists

**Given** the CSV contains duplicate emails
**When** import processes
**Then** duplicates are flagged for review
**And** I can choose to skip, merge, or create anyway

**Given** import completes
**When** I see the summary
**Then** I see counts: imported, skipped, duplicates found
**And** any errors are listed with row numbers

**Given** a CSV row has invalid data
**When** that row is processed
**Then** the row is skipped with an error logged
**And** other valid rows continue to import

---

### Story 10.2: Export Contacts to CSV

As a user,
I want to export my contacts to CSV,
So that I can use my data in spreadsheets or other tools.

**Acceptance Criteria:**

**Given** I am in the export section
**When** I select "Export to CSV"
**Then** I see a field selection interface

**Given** I am selecting fields for export
**When** I view available fields
**Then** I see all contact fields (name, email, phone, company, title, notes, etc.)
**And** I can check/uncheck fields to include

**Given** I want to export all fields
**When** I click "Select All"
**Then** all fields are selected for export

**Given** I have selected fields
**When** I click "Export"
**Then** I choose a save location
**And** the CSV is generated with selected fields as columns

**Given** I want to export only some contacts
**When** I am on the export screen
**Then** I can choose: All Contacts, Current Filter, or Selected Contacts

**Given** contacts have multiple emails or phones
**When** export generates
**Then** multiple values are handled appropriately (e.g., semicolon-separated or multiple columns)

**Given** export completes
**When** I open the CSV
**Then** the file has proper headers matching field names
**And** data is properly escaped and formatted

---
