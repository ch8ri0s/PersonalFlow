# Testing Duplicate Detection Against Existing Database

This document explains how to test the ContactIntelligenceService duplicate detection functionality against an existing database with real data.

## Overview

The duplicate detection test (`ContactIntelligenceService.existing-db.test.ts`) runs against the actual application database instead of using mocked data. This provides real-world testing of the duplicate detection algorithms.

## Prerequisites

1. **Database Initialization**: Ensure the database is initialized with the proper schema:
   ```bash
   npm run db:init
   ```

2. **Native Modules**: Make sure native modules are built for the current Node.js version:
   ```bash
   npm run rebuild-node
   ```

3. **Test Data**: The database should contain some contact data to analyze. You can:
   - Import contacts from the application
   - Add test contacts manually
   - Use the existing data from your application

## Running the Tests

### Quick Test
Run the duplicate detection test with the convenient script:

```bash
npm run test:duplicates-existing
```

This script will:
1. Check if the database exists in `~/Library/Application Support/personalflow/database.db`
2. Rebuild native modules for the current Node.js version
3. Run the Jest test

### Manual Test
You can also run the test directly with Jest:

```bash
npx jest --testPathPattern=ContactIntelligenceService.existing-db.test.ts --verbose
```

**Note**: If the tests skip with "no database available", this is because Jest runs in a sandboxed environment and may not be able to access the database file directly. The test script provides more detailed feedback about the database status.

### Individual Test Cases
Run specific test cases:

```bash
# Run only duplicate detection test
npx jest --testPathPattern=ContactIntelligenceService.existing-db.test.ts --testNamePattern="should find duplicates"

# Run only performance test  
npx jest --testPathPattern=ContactIntelligenceService.existing-db.test.ts --testNamePattern="performance"
```

## What the Tests Do

### 1. Real Database Duplicate Detection
- Connects to the actual application database
- Scans all existing contacts for potential duplicates
- Reports findings with confidence scores and conflict analysis
- Measures performance metrics

### 2. Merge Preview Testing
- Tests the merge preview functionality on real duplicate pairs
- Validates the suggested merge data
- Checks conflict resolution logic

### 3. Filtered Duplicate Detection
- Tests filtering duplicates by specific contact ID
- Validates that results contain only relevant matches

### 4. Performance Analysis
- Measures duplicate detection speed on real data
- Reports processing rates and timing metrics
- Ensures reasonable performance on larger datasets

### 5. Data Quality Analysis
- Analyzes the quality of existing contact data
- Reports statistics on missing fields
- Identifies potential data issues

## Expected Output

The test will provide detailed console output including:

```
🔍 Testing Contact Intelligence Service against existing database...

✅ Database found at: /path/to/PersonalFlow.db
📊 Database size: 156 KB
📅 Last modified: 2025-07-04T13:41:19.000Z

Found 5 contacts in database
Duplicate detection completed in 45ms
Found 2 potential duplicate pairs

Duplicate 1:
  ID: dup-contact-1___contact-2
  Name: John Doe vs John Doe
  Confidence: 95%
  Conflicts: phone

Data Quality Analysis:
  Total contacts: 5
  With email: 5 (100%)
  With phone: 3 (60%)
  With company: 4 (80%)
  With notes: 2 (40%)
  With LinkedIn: 1 (20%)
```

## Troubleshooting

### Database Not Found
```bash
❌ Database not found at: /path/to/PersonalFlow.db
💡 Run the initialization script first: npm run db:init
```

**Solution**: Initialize the database first with `npm run db:init`

### Native Module Errors
```bash
Error: Cannot find module 'better-sqlite3'
```

**Solution**: Rebuild native modules with `npm run rebuild-node`

### No Contacts Found
If the database is empty, the tests will skip duplicate detection and report:
```
Database is empty, skipping duplicate detection test
```

**Solution**: Add some test contacts through the application or manually

### Performance Issues
If tests run slowly (>30 seconds), this might indicate:
- Large dataset requiring optimization
- Database performance issues
- System resource constraints

## Test Configuration

The test can be configured through environment variables:

- `TEST_REAL_DATABASE=true` - Enables real database mode (set automatically by the script)
- `NODE_ENV=test` - Ensures test environment settings

## Integration with CI/CD

To include this test in automated testing:

1. Ensure a test database is available
2. Set up proper test data
3. Include the test in your CI pipeline:

```yaml
# Example GitHub Actions step
- name: Test duplicate detection
  run: |
    npm run db:init
    npm run test:duplicates-existing
```

## Files Involved

- `tests/unit/services/ContactIntelligenceService.existing-db.test.ts` - Main test file
- `scripts/test-duplicates-existing-db.cjs` - Convenience runner script
- `scripts/init-database.cjs` - Database initialization script
- `src/services/ContactIntelligenceService.ts` - Service being tested

## Best Practices

1. **Test Data**: Use realistic test data that represents your actual use cases
2. **Performance**: Monitor test performance as data grows
3. **Isolation**: Ensure tests don't modify production data
4. **Cleanup**: Tests are read-only and don't require cleanup
5. **Validation**: Verify results manually for complex scenarios

This testing approach provides confidence that the duplicate detection functionality works correctly with real-world data patterns and performance characteristics.