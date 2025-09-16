# Company Extraction Test Suite

This directory contains comprehensive test coverage for PersonalFlow's company extraction functionality, focusing on edge cases and employment update scenarios.

## Test Files

### 1. `CompanyExtractionBasicTests.test.ts`
Basic edge cases for email processing and company extraction:
- **Email Validation**: Invalid formats, personal providers, business emails
- **Domain Processing**: Subdomains, international domains, special characters
- **Input Sanitization**: Long emails, malformed domains
- **Business Logic**: Similar domains, numeric domains
- **Error Handling**: Null inputs, response format consistency

### 2. `EmploymentRelationshipTests.test.ts`
Employment relationship management scenarios:
- **Creating Employment**: First employment, secondary employment
- **Updating Employment**: Existing relationships, primary flag management
- **Employment History**: Chronological tracking, gaps, overlaps
- **Company Switching**: Employee moves between companies
- **Data Validation**: Required fields, date validation, constraints

### 3. `CompanyExtractionEdgeCases.test.ts`
Advanced edge cases covering:
- Multiple email addresses (personal + work)
- Invalid/malformed email addresses
- Generic email providers
- Subdomain handling
- Unicode/international domains
- Company switching scenarios
- Special characters and long addresses
- Concurrent processing
- Performance scenarios

### 4. `EmploymentUpdateScenarios.test.ts`
Complex employment scenarios:
- Creating new current employment
- Updating existing to past employment
- Multiple concurrent employments
- Employment history tracking
- Company switching and rejoining
- Department transfers
- Flag consistency (is_current, is_primary)

### 5. `CompanyDataIntegrityTests.test.ts`
Database integrity and constraints:
- Foreign key constraints and cascade deletions
- Duplicate prevention
- Date validation (start_date before end_date)
- Flag consistency management
- Transaction handling
- Data validation edge cases

### 6. `CompanyIntelligenceIntegrationTests.test.ts`
Advanced company intelligence features:
- Company deduplication and merging
- Domain normalization
- Parent/subsidiary relationships
- Company mergers and name changes
- Industry classification
- Network analysis and key contacts

### 7. `CompanyExtractionIPCTests.test.ts`
IPC handler testing:
- Single and batch email extraction
- Email signature processing
- Bulk contact processing
- Employment relationship management
- Error handling and validation
- Performance and security testing

## Key Test Scenarios Covered

### Email Processing Edge Cases
- ✅ Invalid email formats (empty, malformed, missing parts)
- ✅ Personal email providers (gmail, yahoo, etc.)
- ✅ Subdomain emails (mail.company.com)
- ✅ International domains (.co.uk, .de, etc.)
- ✅ Unicode domains (café.fr)
- ✅ Special characters in email addresses
- ✅ Very long email addresses
- ✅ Numeric domains and usernames

### Employment Update Scenarios
- ✅ Creating first employment (sets as primary)
- ✅ Switching companies (end current, start new)
- ✅ Multiple concurrent employments (consulting)
- ✅ Re-joining previous companies
- ✅ Employment gaps and overlaps
- ✅ Promotion within same company
- ✅ Department transfers

### Data Integrity
- ✅ Foreign key constraints
- ✅ Cascade deletions (contact → employments)
- ✅ Duplicate prevention
- ✅ Date validation (start before end)
- ✅ Primary employment uniqueness
- ✅ Flag consistency (is_current aligns with end_date)

### Company Intelligence
- ✅ Company deduplication (Acme Corp vs Acme Corporation)
- ✅ Domain normalization (www.company.com → company.com)
- ✅ Parent/subsidiary relationships
- ✅ Company mergers and acquisitions
- ✅ Industry classification
- ✅ Key contact identification

## Running Tests

```bash
# Run all company extraction tests
npm test -- tests/unit/services/company/

# Run specific test file
npm test -- tests/unit/services/company/CompanyExtractionBasicTests.test.ts

# Run with coverage
npm run test:coverage -- tests/unit/services/company/

# Run in watch mode
npm run test:watch -- tests/unit/services/company/
```

## Test Structure

All tests follow the PersonalFlow testing patterns:
- **Vitest** as the test runner (NOT Jest)
- **Service mocking** with realistic behavior
- **Database mocking** with proper transaction handling
- **Error scenarios** alongside happy paths
- **Performance considerations** for large datasets
- **Integration points** between services

## Coverage Goals

These tests aim to cover:
- **Edge Cases**: All unusual input scenarios
- **Error Conditions**: Database failures, validation errors
- **Business Logic**: Complex employment relationships
- **Data Integrity**: Constraints and consistency
- **Performance**: Large-scale processing
- **Security**: Input sanitization and validation

The test suite provides confidence that the company extraction functionality handles real-world scenarios robustly while maintaining data integrity and performance.