# Phase: fix — re-entry into beat 4 on feedback

Goal: take every open signal on this card's PR — human review comments, the
automated review's findings, red checks, the newest human comment on the
issue — and close it with pushed commits, under the same gate chain as ship.

Precondition: an open PR for the card branch. None → outcome `blocked`
(_"nothing to fix — drag to ▶ Ship"_).

## Procedure

1. Collect the signals, newest first:
   - issue comments since the last `## ▶` summary (`gh issue view --comments`)
   - PR review threads and comments (`gh pr view <n> --comments`,
     `gh api repos/${REPO}/pulls/<n>/comments`, `.../reviews`)
   - failing checks (`gh pr checks <n>`; `gh run view <id> --log-failed` for
     the log)
     Write them as a numbered checklist in `STATE.md` (In progress section).
2. Classify each with `_operating-rules.md` in hand: a defect → root cause
   first (`systematic-debugging` when available), then fix; a design question
   → answer it on the thread from the diff and the contract, do not widen the
   PR; a request that contradicts `facts.yaml` → a contract change: do not
   implement it, surface it as a blocker for the human (the contract is locked
   by humans, not by review comments); an optional nit from the automated
   review → carry it when it is plainly right, otherwise reply why not.
3. Apply ship's gates 2-7 on the card branch: red test for every defect
   first, code green, the full repo quality gate (`npm run typecheck && npm
run lint && npm run test:affected && npm run coverage:diff && npm run
check:repo-coverage && npm run check:components`), self-review,
   drift-sync (`facts.yaml`, `STATE.md`, spec in the same commit), `MEMORY.md`
   lesson with the **mechanism**, not the patch.
4. Merge `origin/${BASE_BRANCH}` into the branch if the PR is behind or
   conflicted (merge commit, never rebase or force-push). Regenerate lockfiles
   with the repo tooling, never by hand.
5. Push. Reply on every thread you addressed (what changed, the commit),
   resolve the threads you closed, re-request the reviewer who asked for
   changes. Update the PR body's criteria → test table if tests moved.
6. Summary comment on the issue: the checklist with ✅ / ⏭ (and why) per
   signal, commits pushed, remaining blockers, next step: _"Drag to
   ▶ Validate for a fresh certification, or merge when green."_

Never skip, disable or quarantine a test to get green. Never push an empty
commit to re-run CI. Two root-caused attempts on one symptom → stop, outcome
`blocked`, name the mechanism.

Outcome: `review` · `blocked`.
