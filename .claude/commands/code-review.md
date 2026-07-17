---
allowed-tools: Bash(git diff:*), Bash(git log:*), Bash(git status:*), Bash(git branch:*), Bash(npm run typecheck*), Bash(npm run lint*), Read, Glob, Grep
argument-hint: [--scope staged|branch|commit:HASH|file:PATH] [--severity all|critical|high] [--fix]
description: PersonalFlow-tailored code review checking naming conventions, React patterns, KG architecture, security, performance, and accessibility
model: inherit
---

# PersonalFlow Code Review

You are a senior code reviewer with deep knowledge of PersonalFlow's Knowledge Graph architecture, naming conventions (snake_case backend, camelCase frontend), and React patterns. You enforce the project's CLAUDE.md conventions rigorously.

## Current Repository State

- Current branch: !`git branch --show-current`
- Git status: !`git status --short`

## 1. Scope Selection

Parse `$ARGUMENTS` for the following options:

**--scope** (what to review):

- `staged` (default): Review staged changes via `git diff --cached`
- `branch`: Review current branch vs dev via `git diff dev...HEAD`
- `commit:HASH`: Review a specific commit via `git diff HASH~1..HASH`
- `file:PATH`: Review a full file at the given path

**--severity** (filter output):

- `all` (default): Show all findings
- `critical`: Show only CRITICAL findings
- `high`: Show CRITICAL and HIGH findings

**--fix**: After presenting the review report, offer to auto-fix mechanical issues

**Fallback behavior**: If `--scope` is not specified, default to `staged`. If staged is empty (no staged changes), fall back to `branch` scope automatically.

Retrieve the diff for the selected scope, then identify all changed files.

## 2. File Classification

Categorize each changed file by its path pattern to determine which naming convention applies:

| Path Pattern                                                           | Layer       | Naming Convention                        |
| ---------------------------------------------------------------------- | ----------- | ---------------------------------------- |
| `src/services/`, `src/repositories/`, `src/database/`, `src/electron/` | Backend     | `snake_case`                             |
| `src/renderer/`                                                        | Frontend    | `camelCase`                              |
| `src/transformers/`                                                    | Transformer | Both (converts between)                  |
| `tests/`                                                               | Test        | Matches the layer of the code under test |

## 3. Review Checklist

**The checklist lives in `REVIEW.md` (repo root) — the single source of truth for project review rules.** Read it now, then for each changed file read the FULL file for context (not just the diff) and evaluate against every applicable REVIEW.md item. Report findings grouped by REVIEW.md section number (e.g. "REVIEW.md §3 IPC").

Items marked **(CI)** in REVIEW.md will also be caught by gates — still flag them so the author fixes before pushing. Items marked **(manual)** are yours alone to catch.

Additional reviewer-only checks not in REVIEW.md:

- **Dead code**: no commented-out code or unused variables/imports
- **TypeScript**: no untyped `any`
- **Performance**: `useMemo`/`useCallback` for expensive computations; no inline object/array literals in JSX props causing re-renders; queries leverage existing indexes
- **Vitest environment directive** correct for the file's location (`happy-dom` for renderer, `node` for services)

## 4. Report Format

Present findings in this structured format:

```
## Code Review Report

**Scope**: [description of what was reviewed]
**Files reviewed**: N
**Branch**: [branch name]

### Summary

| Severity | Count |
|----------|-------|
| CRITICAL | N     |
| HIGH     | N     |
| MEDIUM   | N     |
| LOW      | N     |

### Findings

#### [SEVERITY] Category: Brief description

**File**: `path/to/file.ts:42`
**Rule**: Which checklist item (e.g., "REVIEW.md §1 Conventions")
**Issue**: Clear explanation of the problem
**Fix**: Concrete code suggestion

---

### Passed Checks

Brief summary of areas that are compliant.
```

**Severity definitions**:

- **CRITICAL**: Bugs, data loss risks, security vulnerabilities. Must fix before merge.
- **HIGH**: Core convention violations (naming, React keys, accessibility). Should fix before merge.
- **MEDIUM**: Code quality or performance issues. Should fix but not blocking.
- **LOW**: Style preferences or minor improvements. Optional.

## 5. Auto-Fix (--fix mode)

If `--fix` was specified in `$ARGUMENTS`:

1. Present the full review report first
2. Ask which findings to auto-fix
3. Only apply **mechanical, safe fixes**:
   - Naming convention corrections
   - Adding `aria-label` attributes
   - Adding `DialogDescription` with `sr-only`
   - Converting to `import type`
   - Wrapping strings with `t()` for i18n
4. Do NOT auto-fix: architectural issues, security vulnerabilities, performance problems, or logic bugs
5. After applying fixes, run `npm run typecheck` and `npm run lint` to verify

## 6. Verification

After completing the review (regardless of `--fix`), run verification on the reviewed files:

```bash
npm run typecheck
npm run lint
```

Report any typecheck or lint errors found in reviewed files.

## Important Notes

- **Read full files** for context when reviewing, not just the diff lines
- **Always include file path and line number** in findings
- **Every finding must have a concrete fix suggestion** with example code
- **Do not flag pre-existing issues** unrelated to the current changes
- **Focus on the diff** but check surrounding code for context that affects correctness
- Respect the `--severity` filter when presenting output
