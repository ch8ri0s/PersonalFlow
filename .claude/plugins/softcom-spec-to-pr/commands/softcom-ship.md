---
description: Drive one slice from contract to an open PR — engine-pluggable (native | openspec | bmad), Facts-First gates constant. Stops at the PR for human merge.
argument-hint: '<slice-id-or-path> [--engine=native|openspec|bmad] [--base=<branch>] [--enforce-coverage]'
---

The user wants to take ONE slice end-to-end — from a locked contract to an open
PR — with the Facts-First verification gates applied regardless of the
generation engine. Invoke the `spec-to-pr-pipeline` skill and run the per-slice
loop (Phase 4 of the runbook).

## Parse `$ARGUMENTS`

- First token = the slice: an id (e.g. `40-4`), a path to a frame/contract/spec,
  or a one-line description. If empty, ask which slice.
- `--engine=` overrides auto-detection · `--base=` sets the diff/PR base
  (default: the integration branch, usually `dev`) · `--enforce-coverage` runs
  the new-code gate in blocking mode.

## Detect the engine (unless `--engine` given)

- `openspec/` present → **openspec** (translate given spec → `/opsx:propose` → `tasks.md`).
- `_bmad/` + `sprint-status.yaml` present → **bmad** (`create-story` → `dev-story`).
- otherwise → **native** (plain Claude Code).

Echo the chosen engine in one line so the user can override.

## Preconditions

- Clean working tree on the integration branch; pull latest.
- Create `feature/<slice>` from the integration branch (one slice = one branch = one PR).
- **Read `MEMORY.md`** (if present) and surface the lessons relevant to this
  slice as a known-gotchas checklist the work must clear.

## Run the constant gate chain — do NOT skip; halt only on the documented conditions

1. **Frame & Contract.** Ensure the slice has an outcome + acceptance scenarios
   (Gherkin / ACs). If a `frame.md` / `contract.md` / spec is missing, produce it
   via the engine. Run the contract gate (`/softcom-check` if the
   `softcom-facts-first-squad` plugin is installed): every acceptance line is a
   `fact` (with a verification method), `commentary`, or `delete`. **HALT for a
   human** if a scenario is non-verifiable or a no-go category lacks a check.
2. **Facts (red).** Write failing tests for each scenario BEFORE production code.
   Confirm they fail for the right reason.
3. **Code (green).** Implement until the red facts pass.
4. **Quality.** Run the project's gates: typecheck, lint, the new-code coverage
   gate (`npm run coverage:diff` if wired — see the `new-code-coverage-gate`
   skill), and respect SonarCloud. All green.
5. **Self-review.** A focused adversarial pass (naming, error paths,
   accessibility, privacy/egress, backward-compat). Fix what you find.
   **Append any new lesson to `MEMORY.md` in this same PR.**
6. **Drift-sync.** Reconcile spec ↔ code in the SAME commit (the non-negotiable).
   With the openspec engine, `/opsx:archive` folds the delta into the
   source-of-truth spec.
7. **PR.** Commit, push `feature/<slice>`, open a PR whose body is a **green-facts
   DoD checklist** (reviewers challenge the facts, not the prose). Link the slice docs.

## Stop at the open PR

Never auto-merge. The post-PR automated review + CI + the new-code gate are the
last automated gates; a human does the final review and merge.

End with the PR URL and the green-facts checklist.
