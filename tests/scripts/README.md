# Test Scripts

Utility scripts for managing and analyzing the PersonalFlow test suite.

## Available Scripts

### 1. Test Data Seeding (`seed-test-data.ts`)

Populates the test database with realistic data for development and testing.

```bash
# Standard development environment (100 contacts, 20 companies)
npx ts-node tests/scripts/seed-test-data.ts --scenario standard

# Quick iteration (10 contacts)
npx ts-node tests/scripts/seed-test-data.ts --scenario minimal

# Performance testing (2000 contacts)
npx ts-node tests/scripts/seed-test-data.ts --scenario stress

# Custom configuration
npx ts-node tests/scripts/seed-test-data.ts --contacts 500 --companies 50 --verbose
```

**Options:**

- `--scenario <name>` - Predefined: minimal, standard, full, stress
- `--contacts <n>` - Number of contacts (default: 100)
- `--companies <n>` - Number of companies (default: 20)
- `--relations <n>` - Number of relationships (default: 50)
- `--clean` - Clean existing data first
- `--dry-run` - Preview without writing

---

### 2. Test Timing Analysis (`analyze-test-timing.ts`)

Analyzes test execution times to identify slow tests and performance trends.

```bash
# Analyze default results file
npx ts-node tests/scripts/analyze-test-timing.ts

# Custom threshold and output
npx ts-node tests/scripts/analyze-test-timing.ts --threshold 500 --top 30

# Generate markdown report
npx ts-node tests/scripts/analyze-test-timing.ts --format markdown --output SLOW_TESTS.md

# Compare with previous run
npx ts-node tests/scripts/analyze-test-timing.ts --compare previous-results.json
```

**Options:**

- `--input <file>` - Results JSON path (default: coverage/results.json)
- `--threshold <ms>` - Slow test threshold (default: 1000ms)
- `--top <n>` - Show top N slowest (default: 20)
- `--format <type>` - Output: table, json, markdown
- `--compare <file>` - Compare with previous results
- `--output <file>` - Write to file

---

### 3. Flaky Test Detection (`detect-flaky-tests.ts`)

Identifies flaky tests by running them multiple times.

```bash
# Default (5 runs per test)
npx ts-node tests/scripts/detect-flaky-tests.ts

# More thorough detection
npx ts-node tests/scripts/detect-flaky-tests.ts --runs 10

# Specific pattern
npx ts-node tests/scripts/detect-flaky-tests.ts --pattern "tests/unit/**/*.test.ts"

# Generate report and quarantine flaky tests
npx ts-node tests/scripts/detect-flaky-tests.ts --quarantine --output FLAKY_TESTS.md
```

**Options:**

- `--pattern <glob>` - Test file pattern
- `--runs <n>` - Runs per test (default: 5)
- `--threshold <n>` - Min failures for flaky (default: 1)
- `--parallel` - Run tests in parallel
- `--quarantine` - Add to quarantine list
- `--format <type>` - Output: table, json, markdown

---

### 4. Test Documentation Generator (`generate-test-docs.ts`)

Generates comprehensive test documentation from test files.

```bash
# Generate markdown catalog
npx ts-node tests/scripts/generate-test-docs.ts

# HTML output
npx ts-node tests/scripts/generate-test-docs.ts --format html --output docs/tests.html

# Include code snippets
npx ts-node tests/scripts/generate-test-docs.ts --include-code --verbose
```

**Options:**

- `--output <file>` - Output file (default: tests/TEST_CATALOG.md)
- `--format <type>` - Output: markdown, html, json
- `--pattern <glob>` - Test file pattern
- `--include-code` - Include test code snippets
- `--verbose` - Detailed progress

---

## Quick Reference

| Task               | Command                                                           |
| ------------------ | ----------------------------------------------------------------- |
| Seed dev data      | `npx ts-node tests/scripts/seed-test-data.ts --scenario standard` |
| Find slow tests    | `npx ts-node tests/scripts/analyze-test-timing.ts`                |
| Detect flaky tests | `npx ts-node tests/scripts/detect-flaky-tests.ts --runs 10`       |
| Generate docs      | `npx ts-node tests/scripts/generate-test-docs.ts`                 |

## Integration with CI

These scripts can be integrated into CI pipelines:

```yaml
# .github/workflows/test-analysis.yml
jobs:
  analyze:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - run: npm test -- --reporter=json --outputFile=coverage/results.json
      - run: npx ts-node tests/scripts/analyze-test-timing.ts --format json --output timing.json
      - uses: actions/upload-artifact@v4
        with:
          name: test-analysis
          path: timing.json
```

## Files Generated

| Script              | Output Files                          |
| ------------------- | ------------------------------------- |
| seed-test-data      | (database entries)                    |
| analyze-test-timing | SLOW_TESTS.md, timing.json            |
| detect-flaky-tests  | FLAKY_TESTS.md, tests/quarantine.json |
| generate-test-docs  | tests/TEST_CATALOG.md                 |
