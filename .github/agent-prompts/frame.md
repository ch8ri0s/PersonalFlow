# Phase: frame — beats 1 + 2 (Frame → Check)

Goal: turn the card into a locked, verifiable contract — `frame.md`, `STATE.md`,
the contract-check report and `facts.yaml` on the card branch — and put the
human in a position to lock it from the issue comment alone.

## Procedure

1. Read the card and its comments. If a human comment since the last `## ▶
frame` summary answers earlier `> Gap:` markers, treat those answers as
   input (re-framing is in scope; the memlog is the issue thread).
2. Ensure the card branch and slice folder (preamble). If `frame.md` already
   exists, this is a **re-frame**: keep stable `FCT-NNN` ids on re-check.
3. **Beat 1** — run `/softcom-dev-workflow:softcom-frame` in non-interactive
   agent mode with the issue body (user story, EARS acceptance criteria,
   out-of-scope, affected modules) as the input. Save `frame.md` and `STATE.md`
   in the slice folder. Fill the loop budget (§ 2a) with the house defaults
   from the skill when the card gives none, and say so with a `> Gap:`.
   - Gate `post-frame`: pass when all five sections are non-empty **and** the
     open questions (incl. `> Gap:` markers) are ≤ 3. On fail, stop after this
     beat: post the frame with its gaps, outcome `review`.
4. **Beat 2** — run `/softcom-dev-workflow:softcom-check` on `frame.md` plus
   the card's acceptance criteria. Save `contract-check-report.md`,
   `contract-check-report.html` (via `softcom-render`) and `facts.yaml` in the
   slice folder. Record `source_class: non-confidential` unless the content
   trips the PII scanner, in which case stop with outcome `blocked`.
   - Gate `post-check`: pass when `unverifiableClaims = 0` in Outcome, No-gos
     and contract behaviour. On fail, still save everything and report the
     unverifiable lines as the clarification list.
5. Commit the slice folder on the card branch (`docs(issue-${ISSUE_NUMBER}):
frame + contract check`), push with `git push -u origin <branch>`.
6. Summary comment: the frame (five fields), the totals line of the check
   report, the red flags, the open questions / gaps as a checklist the human
   can answer in a reply, the branch name, and the next step:
   _"Lock the contract by dragging the card to ▶ Slice (one slice: drag to
   ▶ Ship directly). To re-frame, answer the gaps here and drag to ▶ Frame."_

Outcome: `review` (both gates passed or frame has gaps) · `blocked` (confidentiality halt or the card has no acceptance criteria at all).
