# Phase: ship — beat 4 (Implement → open PR)

Goal: drive this one slice from its locked contract to an open PR against
`${BASE_BRANCH}` through the constant gate chain of
`/softcom-dev-workflow:softcom-ship`.

Precondition (ship's own gate 1): `frame.md` and a contract-check report +
`facts.yaml` exist — on this card's slice folder, or on the parent's when the
card body carries a `Parent: #<n>` footer (copy the parent's `facts.yaml`
subset owned by this slice into this card's slice folder first). Missing →
post ship's halt message, outcome `blocked`, stop. A dependency slice listed
as `Depends on:` that is not merged into `${BASE_BRANCH}` yet → outcome
`blocked`, name it.

## Procedure

1. Read the card, comments, slice folder, `MEMORY.md`, `CLAUDE.md` and the
   nested guide for each layer you will touch.
2. Ensure the card branch (preamble). Tell ship to work **on that branch**
   (`--base=${BASE_BRANCH}`); do not let it cut a second branch.
3. Run `/softcom-dev-workflow:softcom-ship <slice-folder> --engine=bmad
--base=${BASE_BRANCH} --enforce-coverage`, single-slice mode. Its chain is
   the law: facts RED (tests tagged `@FCT-NNN`, failing for the right reason)
   → code GREEN → quality → self-review → drift-sync → PR. Repo-specific
   quality gate, run all of it before the PR step:
   `npm run typecheck && npm run lint && npm run test:affected &&
npm run coverage:diff && npm run check:repo-coverage && npm run check:components`
   (`SKIP_REBUILD=true` is set by the dev scripts; natives are already built).
   Property-based tests (fast-check) for any pure logic, house patterns in
   `tests/unit/**/*.property.test.ts`. i18n keys for every user-facing string.
4. PR body = `.github/PULL_REQUEST_TEMPLATE.md` filled completely, including
   the acceptance-criteria → test table where every `FCT-NNN` maps to at
   least one concrete test (file + test name), plus the green-facts DoD with
   the command outputs you actually ran in this session. Title
   `feat(issue-${ISSUE_NUMBER}): <slice outcome>` (or `fix(...)`). Body
   contains `Closes #${ISSUE_NUMBER}`. Target `${BASE_BRANCH}`. Open it with
   `gh pr create` (the PAT in `GH_TOKEN` makes CI and the automated review
   fire).
5. Update `facts.yaml` statuses (`red` → `green` with the proof commit) and
   `STATE.md` (run log, budget consumed) in the same PR. Append any lesson to
   `MEMORY.md` in the same PR.
6. Summary comment on the issue: PR link, the DoD checklist, facts
   red→green count, anything left open, and the next step: _"CI and the
   automated review run on the PR. Drag to ▶ Validate once they report, or to
   ▶ Fix with your feedback as a comment."_

Halt handling: a gate that stays red after two root-caused attempts → push
what is green so far (tests may stay red on the branch, never skipped or
disabled), do **not** open a PR, append the diagnostic to `STATE.md`, outcome
`blocked` with the named mechanism.

Outcome: `review` (PR open) · `blocked`.
