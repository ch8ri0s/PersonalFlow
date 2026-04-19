# Quality Loop — Design Spec
**Date:** 2026-04-18  
**Status:** Approved

## Purpose

An unsupervised `/loop` prompt that continuously improves PersonalFLOW's code quality. Each iteration picks the single highest-priority actionable item from a fixed ladder, fixes it in an isolated git worktree, verifies it passes all checks, creates a PR (the log artifact), cleans up the worktree, and self-schedules the next wakeup adaptively.

---

## Priority Ladder

The loop evaluates in this order and acts on the **first** item it finds:

| Level | Category | Detection method | Blast radius |
|-------|----------|-----------------|--------------|
| P0 | Structural bugs | grep for snake_case IPC accesses, `any` casts on response data, `\|\|` fallback patterns on IPC responses | Low — targeted fixes |
| P1 | Critical coverage gaps | `npm run test:coverage` → Tier 1-2 files (<40% branch) | Low — test additions only |
| P2 | Code health | `check:circular`, `check:legacy`, `check:components` (over-size), unused exports | Low-Med |
| P3 | Tier 3 coverage gaps | Hooks/utils below 40% line coverage | Low |
| P4 | i18n completeness | Keys in en.json missing from fr.json, hardcoded strings in renderer | Low |

If multiple items exist at the same level, pick the one with the best risk/effort ratio (most coverage gained, or smallest blast radius).

---

## Per-Iteration Execution Flow

```
1. ASSESS
   - Run fast structural grep (P0) — always first, cheap
   - If nothing: run quality checks (P2) — cheap
   - If nothing: run coverage (P1/P3) — expensive, only when needed
   - If nothing: check i18n (P4)

2. PICK ONE TASK
   - Highest-priority item from ladder
   - Skip items on the backoff list (failed in last 3 iterations)

3. WORKTREE
   git worktree add /tmp/pf-loop-YYYYMMDD-HHmm -b quality/loop-YYYYMMDD-HHmm dev

4. FIX
   - Work entirely inside the worktree
   - Respect hard stops (see Safety Rails)

5. VERIFY (inside worktree)
   npm run typecheck && npm run lint && npx vitest run --changed HEAD

6. PR
   gh pr create --base dev
   Title: "quality(loop): <what was fixed>"
   Body: what was found · what was changed · before/after metric

7. CLEANUP
   git worktree remove /tmp/pf-loop-YYYYMMDD-HHmm --force
   (branch stays on remote for the PR)

8. SCHEDULE NEXT WAKEUP
   P0 items still remain  → 60s
   P1-P2 work was found   → 270s
   P3-P4 only             → 1200s
   Nothing found          → 1800s
```

---

## Safety Rails

### Hard stops — never touch these files/paths:
- `src/electron/oauth/` — authentication flows
- `src/database/migrations/` — DB migrations (schema changes need human review)
- `scripts/deployment-*`, `.github/workflows/` — release pipeline
- `src/main/preload.ts` — IPC surface (high blast radius, touches all clients)
- Any file whose last human commit is within 24h (avoids conflicts with active work)

### Failed iteration protocol:
A failed iteration is one where any of these occur:
- `typecheck` fails after the fix
- `lint` fails after the fix
- A previously-passing test now fails
- Worktree cannot be created

On failure:
1. Clean up the worktree (`git worktree remove --force`)
2. Delete the branch (`git branch -D quality/loop-*`)
3. Add the item to backoff list (skip for next 3 iterations)
4. Schedule next wakeup at 270s
5. Do NOT create a PR

---

## Adaptive Pacing Logic

The loop self-paces to avoid burning cache budget on idle cycles:

- **Active backlog** (P0-P2 items found): stay in 60-270s window (cache warm)
- **Light backlog** (P3-P4 only): 1200s (one cache miss buys 20min of idle)  
- **Nothing found**: 1800s (30min — check again later, maybe new commits landed)

---

## PR as Log

Each PR is the log artifact. The description must include:

```
## What was found
[One-sentence description of the issue and how it was detected]

## What was changed
[Files modified, what changed]

## Before → After
[Metric: coverage % delta, warning count delta, etc.]

## Checks
- [x] typecheck passes
- [x] lint passes  
- [x] affected tests pass
```

No separate log file. The PR queue is the audit trail.

---

## Out of Scope

- Pushing to `main` or `dev` directly
- Modifying business logic (service facades, IPC handlers)
- Any destructive operation (dropping tables, removing migrations)
- Auto-merging PRs (human reviews and merges)
