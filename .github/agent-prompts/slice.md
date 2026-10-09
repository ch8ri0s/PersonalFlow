# Phase: slice — beat 3 (Plan → split)

Goal: break the locked contract into independently shippable slices and make
each one its own card, so ▶ Ship always works on exactly one slice.

Precondition: the slice folder holds `frame.md` and a contract-check report
with `facts.yaml`. If not: post _"This card has no locked frame/contract —
drag it to ▶ Frame first."_, outcome `blocked`, stop.

## Procedure

1. Read the card, its comments, `frame.md`, `facts.yaml`, `MEMORY.md`.
2. Run `/softcom-dev-workflow:softcom-slice` on the slice folder. Save the
   ordered table as `slices.md` in the slice folder (SPIDR pattern, owned
   `FCT-NNN` scenarios, depends-on, appetite). Every slice must pass the
   5-point test; show how failed candidates were split.
3. **Split rule.**
   - **One slice** → no sub-issues. Record `selectedSlice: 1` in `STATE.md`.
     Next step for the human: ▶ Ship.
   - **Two or more slices** → create one GitHub sub-issue per slice with
     `gh issue create` (title `[task] <slice outcome>`, label `agent-task`,
     body: the Agent-task template sections filled from the slice — user
     story = slice outcome, acceptance criteria = the owned `FCT-NNN` facts in
     EARS form, out-of-scope = the other slices, affected modules, and a
     `Parent: #${ISSUE_NUMBER} · Slice: <n>/<total> · Depends on: <ids>`
     footer). Link each as a sub-issue of #${ISSUE_NUMBER} with
     `gh api --method POST /repos/${REPO}/issues/${ISSUE_NUMBER}/sub_issues -f sub_issue_id=<id>`;
     if the endpoint is unavailable, a task list in the parent body is the
     fallback. Add each child to the board's Inbox:
     `node scripts/kanban/board.cjs status <child-number> inbox`. Label the
     parent `agent:epic`. In each child's body, point at the parent's slice
     folder (children reuse the parent's `frame.md` and `facts.yaml`; each
     child ships on its own `feature/issue-<child>-<slug>` branch).
4. Commit `slices.md` + `STATE.md` on the card branch and push.
5. Summary comment: the slice table, the list of created children (links)
   with their dependency order, and the next step: _"Drag slice 1 (#<n>) to
   ▶ Ship. Slices that depend on it wait for its merge."_ For a single slice:
   _"Drag this card to ▶ Ship."_

Outcome: `review`.
