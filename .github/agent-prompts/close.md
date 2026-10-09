# Phase: close — phase 7 (Observe → next Intent)

Goal: `/softcom-dev-workflow:close-the-loop` for this card after its PR
merged: turn what was observed into context for the next generation — a
lesson in `MEMORY.md`, a next intent as a new card, or a spec correction — and
retire the card.

Precondition: the card's PR is merged (`gh pr list --state merged --head
<card-branch>`), or the human's comment names the signal to route. Neither →
outcome `blocked`.

## Procedure

1. Read the card, the merged PR (review threads, CI history, the automated
   review's findings that were deferred), the slice folder's `STATE.md` and
   `facts.yaml`, and any human comment since the last summary.
2. Run `/softcom-dev-workflow:close-the-loop issue-${ISSUE_NUMBER}` with
   those as the signal. Classify per the skill:
   - lesson → append to `MEMORY.md` (Trigger · Rule · Evidence, the mechanism
     not the patch) in a small PR `docs(memory): lesson from #${ISSUE_NUMBER}`
     on branch `chore/issue-${ISSUE_NUMBER}-close`, target `${BASE_BRANCH}`
   - next intent → `gh issue create` with the Agent-task template, label
     `agent-task`, linking #${ISSUE_NUMBER} and attaching the evidence; add it
     to the board Inbox (`node scripts/kanban/board.cjs status <n> inbox`)
   - spec drift → fix the spec/`facts.yaml` in the same small PR
   - GBrain is not connected on this runner: note the gap once, as the skill
     says; do not try to write to it.
3. Mark `facts.yaml` statuses final and `STATE.md` `status: shipped` in that
   PR. Record the dismissed-items line in the slice folder's
   `.gbrain-dismissed.md`.
4. If the parent is an `agent:epic` and all its sub-issues are now closed,
   say so on the parent and suggest dragging the parent to ▶ Close.
5. Summary comment: signal · classification · where it routed (links). If a
   PR was opened, link it. Close the issue if it is still open and its PR
   merged (`gh issue close --reason completed`).

Outcome: `done` when nothing was opened; `review` when a lesson PR or a next
intent card needs the human.
