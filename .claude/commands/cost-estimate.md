---
allowed-tools: Bash(git:*), Read, Glob, Grep
description: Estimate the cost/complexity of implementing a feature, fix, or change
model: sonnet
---

# Cost Estimate

Analyze and estimate the cost/complexity of implementing the requested change.

**User request**: $ARGUMENTS

## Task

Provide a structured cost estimate for the requested work. Follow these steps:

### 1. Understand the Scope

- Parse the user's request to identify what needs to change
- Search the codebase to find all affected files, services, and components
- Identify dependencies and downstream impacts

### 2. Break Down the Work

For each logical unit of work, identify:

- Files to create or modify
- Tests to write or update
- Migrations or config changes needed

### 3. Assess Complexity

Rate each work item:

- **Trivial**: Config change, rename, simple text update (minutes)
- **Small**: Single file change, straightforward logic (< 1 hour)
- **Medium**: Multiple files, some design decisions needed (1-3 hours)
- **Large**: Cross-cutting concern, significant new logic (3-8 hours)
- **XL**: New subsystem, major refactor, architectural change (1-2 days)

### 4. Identify Risks

Flag potential complications:

- Breaking changes to existing APIs or interfaces
- Migration requirements
- Test coverage gaps
- Dependencies on external systems
- Areas of uncertainty requiring investigation

### 5. Output Format

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
COST ESTIMATE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

REQUEST
  [Summary of what was requested]

AFFECTED AREAS
  - [area 1]: [files/components]
  - [area 2]: [files/components]

WORK BREAKDOWN
  1. [Task] .................. [Complexity]
     Files: [list]
  2. [Task] .................. [Complexity]
     Files: [list]
  ...

TESTS REQUIRED
  - [test 1]
  - [test 2]

RISKS & UNKNOWNS
  - [risk 1]
  - [risk 2]

OVERALL COMPLEXITY: [Trivial | Small | Medium | Large | XL]

SUMMARY
  Total work items: N
  New files: N
  Modified files: N
  Tests to write/update: N

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

Be specific about file paths and concrete changes. Do not pad estimates. If parts are uncertain, say so explicitly rather than inflating the estimate.
