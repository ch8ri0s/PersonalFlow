# CSV Import Test Suite Documentation

This document provides comprehensive information about the CSV import test suite for PersonalFlow CRM, covering the entire import pipeline from file selection to database storage.

## 📋 Test Coverage Overview

The test suite covers the complete CSV import workflow with focus on **Outlook CSV format** and real-world scenarios:

### ✅ What's Tested

1. **Unit Tests** - Core import logic and validation
2. **Integration Tests** - Complete pipeline including Electron IPC handlers  
3. **End-to-End Tests** - Full user workflow with modal interactions
4. **Performance Tests** - Large dataset handling (1000+ contacts)
5. **Security Tests** - CSV injection, XSS, and sanitization
6. **Real-World Scenarios** - Mixed data quality, international characters, encoding issues

### 🎯 Outlook CSV Format Support

The tests specifically validate support for common Outlook CSV export formats:

- **Standard Fields**: First Name, Last Name, Email Address, Business Phone, Company, Job Title
- **Address Fields**: Business/Home Street, City, State, Postal Code, Country  
- **Multiple Contacts**: Email 2 Address, Email 3 Address, Home Phone, Mobile Phone
- **Extended Fields**: Notes, Categories, Department, Web Page
- **Office 365 Export**: Title, Middle Name, Suffix, Business Fax
- **International Formats**: Prénom, Nom, Adresse électronique (French), etc.

### 🚫 Unmapped Fields Handling

Tests verify that unmapped fields are gracefully ignored:
- Anniversary, Birthday, Spouse, Children
- Assistant's Phone, Pager, Business Fax  
- Priority, Private, Sensitivity flags
- Custom fields not in the target schema

## 🗂️ Test File Structure

```
tests/
├── unit/
│   ├── services/
│   │   └── ContactImportAgent.comprehensive.test.ts    # Core import logic
│   └── electron/
│       └── handlers/
│           └── csvImportHandlers.test.ts               # IPC handlers
├── integration/
│   └── csvImportPipeline.integration.test.ts          # Full pipeline
├── e2e/
│   └── csvImportComplete.e2e.test.ts                  # End-to-end workflow
├── fixtures/
│   └── csvTestData.ts                                  # Test data scenarios
└── README.md                                           # This file
```

## 🧪 Test Scenarios

### 1. Perfect Data Scenarios
- Clean Outlook exports with all standard fields
- Proper field mapping and validation
- Complete contact information

### 2. Real-World Data Quality Issues
- Missing fields (empty first name, no email)
- Invalid email formats
- Inconsistent phone number formats
- Mixed case and extra whitespace
- Partial contact information

### 3. International and Encoding Tests
- UTF-8 character support (José, García, 田中, 太郎)
- Multiple languages (Spanish, German, French, Japanese, Chinese, Arabic, Russian)
- BOM handling in CSV files
- Different encoding detection

### 4. Edge Cases and Error Handling
- Empty files
- Headers-only files
- Malformed CSV structure
- Extremely long field values
- Special characters and escape sequences
- Duplicate email detection

### 5. Security and Sanitization
- CSV injection attempts (`=cmd|'/c calc'!A0`)
- XSS prevention (`<script>alert('xss')</script>`)
- SQL injection protection (`'; DROP TABLE contacts; --`)
- Formula sanitization (`@SUM(A1:A2)`, `+cmd`)

### 6. Performance Testing
- Small datasets (100 contacts)
- Medium datasets (1,000 contacts)  
- Large datasets (5,000 contacts)
- Extra-large datasets (10,000 contacts)
- Memory usage validation
- Import cancellation support

### 7. User Experience Flows
- File selection dialog
- CSV preview with sample data
- Field mapping suggestions
- Data quality warnings
- Progress tracking with cancellation
- Error reporting and rollback options
- Import summary and statistics

## 🚀 Running the Tests

### Prerequisites

```bash
npm install
```

### Run All CSV Import Tests

```bash
# All CSV-related tests
npm test -- --testNamePattern="CSV|csv"

# Specific test categories
npm test tests/unit/services/ContactImportAgent.comprehensive.test.ts
npm test tests/integration/csvImportPipeline.integration.test.ts
npm test tests/e2e/csvImportComplete.e2e.test.ts
```

### Run with Coverage

```bash
npm run test:coverage -- --testNamePattern="CSV|csv"
```

### Run Performance Tests

```bash
# Large dataset tests
npm test -- --testNamePattern="large|performance"
```

### Run Security Tests

```bash
# Security and sanitization tests
npm test -- --testNamePattern="security|injection|sanitiz"
```

## 📊 Test Data Fixtures

The `csvTestData.ts` fixture provides realistic test scenarios:

### Available Datasets

- `perfectData` - Clean, complete contacts (5 records)
- `mixedQuality` - Real-world data issues (8 records)
- `problematicData` - Validation challenges (6 records)
- `internationalData` - Multi-language support (7 records)
- `largeDataset(count)` - Generated data for performance testing
- `office365Export` - Microsoft Office 365 format
- `outlook2019Enterprise` - Outlook 2019 enterprise format

### Field Mapping Test Cases

- Standard Outlook field names
- Alternative field names (Given Name, Family Name)
- International field names (French, German)
- Complex exports with many columns

## 🔍 What Each Test Validates

### Unit Tests (`ContactImportAgent.comprehensive.test.ts`)

**Standard Field Mapping**
- ✅ Maps First Name → firstName
- ✅ Maps Email Address → email  
- ✅ Maps Business Phone → phone (priority over home/mobile)
- ✅ Maps Company → company
- ✅ Handles full name parsing when first/last empty

**Real-World Scenarios**
- ✅ Processes 1000+ contacts efficiently
- ✅ Preserves international characters
- ✅ Handles CSV special characters and quotes
- ✅ Manages mixed data quality gracefully
- ✅ Detects and reports duplicates

**Error Handling**
- ✅ Rejects empty files
- ✅ Handles malformed CSV structure
- ✅ Sanitizes dangerous content
- ✅ Validates file size limits
- ✅ Prevents concurrent imports

### Integration Tests (`csvImportPipeline.integration.test.ts`)

**Complete Pipeline Flow**
- ✅ File selection to completion
- ✅ Modal validation workflow
- ✅ Progress updates to renderer
- ✅ Field mapping suggestions
- ✅ Risk assessment for large imports

**Validation and Preview**
- ✅ CSV structure validation
- ✅ Sample data preview (first 5 rows)
- ✅ Field mapping confidence scores
- ✅ Data quality analysis
- ✅ Estimated success rate calculation

**Error Recovery**
- ✅ Partial import rollback
- ✅ Detailed error reporting
- ✅ User confirmation for risky imports

### End-to-End Tests (`csvImportComplete.e2e.test.ts`)

**Complete User Workflow**
- ✅ Navigate to import section
- ✅ Select CSV file via dialog
- ✅ Review preview modal
- ✅ Configure field mapping
- ✅ Monitor import progress
- ✅ View completion summary
- ✅ Verify contacts in list

**Modal Interactions**
- ✅ Validation error modals
- ✅ Data quality warnings
- ✅ Import cancellation flow
- ✅ Error details display
- ✅ Success confirmation

**International Support**
- ✅ UTF-8 character display
- ✅ Multi-language contact names
- ✅ International phone formats
- ✅ Address format variations

## 📈 Performance Benchmarks

### Expected Performance Targets

| Dataset Size | Expected Import Time | Memory Usage | Test Timeout |
|--------------|---------------------|--------------|--------------|
| 100 contacts | < 2 seconds | < 50MB | 30 seconds |
| 1,000 contacts | < 10 seconds | < 100MB | 2 minutes |
| 5,000 contacts | < 30 seconds | < 200MB | 5 minutes |
| 10,000 contacts | < 60 seconds | < 400MB | 10 minutes |

### Performance Test Validation

- ✅ Import rate > 100 contacts/second
- ✅ Memory growth < 50MB per 1000 contacts
- ✅ Progress updates every 10% completion
- ✅ UI remains responsive during import
- ✅ Cancellation responds within 1 second

## 🛡️ Security Test Coverage

### CSV Injection Prevention

Tests validate protection against:
- Formula injection (`=`, `+`, `-`, `@` prefixes)
- Command execution attempts
- Macro execution in spreadsheet applications

### XSS Prevention

- HTML tag sanitization
- JavaScript code removal
- Event handler attribute blocking
- Safe display in preview modal

### SQL Injection Protection

- Parameterized query usage
- Input sanitization validation
- Special character handling

## 🐛 Debugging Test Failures

### Common Issues and Solutions

**1. File Permission Errors**
```bash
# Ensure temp directory is writable
sudo chmod 755 /tmp
```

**2. Large File Timeouts**
```bash
# Increase Jest timeout for performance tests
jest --testTimeout=300000
```

**3. Electron App Launch Failures**
```bash
# Check Electron build
npm run build:electron
```

**4. CSV Encoding Issues**
```bash
# Verify UTF-8 support in test environment
locale charmap  # Should show UTF-8
```

### Test Data Debugging

To debug specific CSV scenarios:

```typescript
import { realWorldScenarios } from '../fixtures/csvTestData';

// Log test CSV content
console.log('Mixed Quality CSV:', realWorldScenarios.mixedQuality);

// Generate custom test data
const customCsv = realWorldScenarios.largeDataset(50);
```

## 🔄 Continuous Integration

### GitHub Actions Integration

The test suite runs automatically on:
- ✅ Pull request creation
- ✅ Push to main/dev branches  
- ✅ Nightly performance regression tests
- ✅ Security vulnerability scans

### Test Environment Requirements

- Node.js 18+
- Electron 25+
- 4GB RAM minimum for large dataset tests
- UTF-8 locale support

## 📝 Contributing

When adding new CSV import features:

1. **Add test data** to `csvTestData.ts` fixtures
2. **Write unit tests** for core logic changes
3. **Add integration tests** for new IPC handlers
4. **Update e2e tests** for UI changes
5. **Document** new test scenarios in this README

### Test Naming Convention

```typescript
describe('Feature Area - Test Category', () => {
  test('should behavior when condition', () => {
    // Test implementation
  });
});
```

Example:
```typescript
describe('CSV Import - Outlook Format', () => {
  test('should map business phone to primary phone field', () => {
    // Test implementation
  });
});
```

## 📚 Additional Resources

- [Outlook CSV Export Documentation](https://support.microsoft.com/outlook)
- [CSV RFC 4180 Specification](https://tools.ietf.org/html/rfc4180)
- [PersonalFlow Database Schema](../src/database/schema.sql)
- [Electron IPC Best Practices](../docs/electron-security.md)

---

*This test suite ensures PersonalFlow CRM reliably imports contact data from Outlook and other CSV sources while maintaining data integrity, security, and user experience quality.* 