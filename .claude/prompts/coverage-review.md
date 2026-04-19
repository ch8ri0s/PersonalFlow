# Test Coverage Gap Analysis

You are reviewing the test coverage of the PersonalFLOW codebase to identify gaps, prioritize them by risk, and produce an actionable report.

## Step 1: Generate Coverage Data

Run the full coverage suite and capture output:

```bash
npm run test:coverage 2>&1
```

Then read the HTML coverage report for detailed per-file data:

```bash
# Summary
cat coverage/coverage-summary.json
```

Also read the text summary from the terminal output.

## Step 2: Collect File-Level Coverage

For each directory under `src/`, extract:

- **Statements %**
- **Branches %**
- **Functions %**
- **Lines %**

Focus on these source directories (in priority order):

### Tier 1 — Critical (data integrity, security, money)

- `src/database/` — migrations, schema
- `src/repositories/` — data access layer
- `src/electron/oauth/` — authentication flows
- `src/services/kg/workflows/` — business logic (merge, dedup, sync)
- `src/electron/handlers/migrated/` — IPC boundary (input validation)

### Tier 2 — High (core features)

- `src/services/kg/` — service facades (entity, relation, search, intelligence)
- `src/services/integrations/` — Gmail, LinkedIn, Apple Contacts
- `src/plugins/` — plugin system
- `src/electron/` — Electron main process (excluding oauth/ and handlers/)

### Tier 3 — Medium (utilities, shared logic)

- `src/utils/` — shared utilities
- `src/renderer/src/hooks/` — React hooks (business logic in the frontend)

### Tier 4 — Low (UI, presentation)

- `src/renderer/src/components/` — React components
- `src/renderer/src/pages/` — page components
- `src/renderer/src/ui/` — shadcn primitives (usually no custom logic)

## Step 3: Identify Gaps

For each file with <60% line coverage in Tier 1-2, or <40% in Tier 3, flag it as a gap. For each gap, determine:

1. **What's uncovered** — read the file and the corresponding test file (if one exists). Identify which functions, branches, or code paths lack tests.
2. **Why it matters** — what could go wrong if this code has a bug? (data corruption, auth bypass, silent data loss, broken UX)
3. **Test difficulty** — is this code testable with mocks, or does it need real SQLite / integration setup?

Skip files that are:

- Type-only (`.d.ts`, `types.ts` with only interfaces)
- Re-exports / barrel files (`index.ts` that just re-exports)
- Generated code
- Config files

## Step 4: Produce the Report

Output a structured report with these sections:

### Executive Summary

- Total line coverage %
- Number of critical gaps (Tier 1-2 files below threshold)
- Top 3 riskiest uncovered areas

### Gap Table

| Priority | File            | Lines % | Branches % | Uncovered Area                   | Risk             | Effort       |
| -------- | --------------- | ------- | ---------- | -------------------------------- | ---------------- | ------------ |
| P0       | path/to/file.ts | 12%     | 0%         | Description of what's not tested | What could break | Low/Med/High |

Sort by priority (P0 = must fix, P1 = should fix, P2 = nice to have).

Priority assignment:

- **P0**: Tier 1 file with <30% coverage, OR any file with 0% branch coverage that handles user input or data writes
- **P1**: Tier 1 file with 30-60% coverage, OR Tier 2 file with <30% coverage
- **P2**: Tier 2 file with 30-60% coverage, OR Tier 3 file with <40% coverage

### Recommended CI Thresholds

Based on the current state, recommend updated `coverage.thresholds` values for `vitest.config.ts` that:

- Are achievable with ~1 sprint of test writing
- Ratchet up from current levels (never lower a threshold)
- Target the highest-risk modules first

Format as the actual TypeScript config block that can be pasted into `vitest.config.ts`.

### Action Plan

List the top 10 files to write tests for, ordered by risk-adjusted ROI (high risk + low effort first). For each:

- File path
- What to test (specific functions/branches)
- Suggested test approach (unit with mocks vs integration with real SQLite)
- Estimated test count (rough)

## Constraints

- Do NOT write any test files — this is a report only
- Do NOT modify any source files
- If coverage fails to run, report the error and analyze whatever partial data is available
- Be specific about uncovered code paths — "low coverage" is not actionable, "the `catch` block in `mergeEntities()` at line 142 is never hit" is
