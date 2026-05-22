---
name: squad-frame
description: >
  This skill should be used when a Softcom squad (or a solo engineer on a
  personal / local-first desktop project) is starting a new slice and
  needs to run the Frame beat (beat 1 of the Facts-First charter).
  Trigger phrases include "frame a slice", "start a new slice",
  "kick off a slice", "run a frame session", "squad frame", "frame this
  story", "I am about to start coding", "should we start a slice for X",
  "frame this personal project slice", "frame a PersonalFLOW slice".
  Walks the squad (or single engineer) through the five-field Frame doc
  in 15-30 minutes, detects the repo's existing docs/ layout (e.g.
  PersonalFLOW's numbered `docs/00-vision`, `docs/04-specification`,
  `docs/05-implementation`) and adapts the slice path; otherwise offers
  to scaffold the canonical `docs/slices/<slice>/` layout. Emits a
  ready-to-commit `frame.md` file.
metadata:
  version: '0.2.0'
  author: 'Softcom Technologies'
---

# Squad Frame — Beat 1 action

This skill drives the Frame beat for a new slice. It is the most common entry point into the Facts-First charter.

## When triggered, do this — in order

1. **Confirm scope.** Ask the user: "What story / ticket / BMAD-PRD is this slice based on?" If they have a link or a paste, accept it. If they only have a sentence, accept it. Do not require a long document.

2. **Detect over-speccing.** If the input is a 5+ page document, say so plainly: "This is bigger than a slice. Let's pick the smallest user outcome we can ship inside one appetite and Frame that." Help them pick.

3. **Walk the five fields, one at a time.** Use the exact prompts below. Do **not** dump the whole template on them.

4. **Produce the Frame doc.** Render the `frame-doc.md` template from the `facts-first-templates` skill, filled with the user's answers.

5. **Choose the slice-doc location — adaptive to the existing repo.** Before offering a save path, inspect the user's repo and pick the _least disruptive_ option using the rule below. Do **not** invent a new folder if a convention already exists. Do **not** add a redundant `slices/` interstitial when the parent already groups work-units (e.g. `docs/05-implementation/`) or when a plural-folder vocabulary is already in use (e.g. `docs/plans/`, `docs/stories/`). The slice's own name (`YYYY-MM-<topic>`) is enough disambiguation when the parent is unambiguous. Confirm the choice with the user in one sentence; if they refuse, fall back to the canonical layout.

   **Adaptive decision rule — three steps, in order:**

   **Step 1 — Mirror the host repo's plural-folder vocabulary.** If the repo has a folder whose noun matches "slice" semantics (a unit of work or planning), reuse it as the parent. Do **not** introduce a new `slices/` word.

   | Host folder spotted             | Slice folder lives at           |
   | ------------------------------- | ------------------------------- |
   | `docs/plans/`                   | `docs/plans/<slice-name>/`      |
   | `docs/stories/`                 | `docs/stories/<slice-name>/`    |
   | `docs/sprints/`                 | `docs/sprints/<slice-name>/`    |
   | `docs/work-items/` / `tickets/` | `docs/work-items/<slice-name>/` |
   | `docs/features/`                | `docs/features/<slice-name>/`   |

   **Step 2 — Sit directly under a numbered or topical parent.** If the parent folder _already_ implies "this is where work-units go" (a numbered section, an explicit implementation tier, or a single-purpose specs folder), drop the slice folder right under it — **no** `slices/` interstitial.

   | Host folder spotted                           | Slice folder lives at                  |
   | --------------------------------------------- | -------------------------------------- |
   | `docs/05-implementation/` (e.g. PersonalFLOW) | `docs/05-implementation/<slice-name>/` |
   | `docs/04-specification/` only                 | `docs/04-specification/<slice-name>/`  |
   | `docs/specs/` or `docs/specifications/`       | `docs/specs/<slice-name>/`             |

   **Step 3 — Scaffold the canonical `docs/slices/` only when there is nothing to respect.** This is the greenfield default.

   | Host state                                                    | Slice folder lives at                                                                                    |
   | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
   | `docs/adr/` or `docs/decisions/` only (flat ADR-style layout) | `docs/slices/<slice-name>/`                                                                              |
   | Other `docs/` with no clear sub-convention                    | `docs/slices/<slice-name>/`                                                                              |
   | No `docs/` folder at all                                      | **Offer to scaffold** `docs/slices/<slice-name>/` and a `docs/README.md` stub. Never write to repo root. |
   | Monorepo with package-level `docs/`                           | Re-apply steps 1-3 inside `<package>/docs/`; ask the user which package owns the slice.                  |

   Always echo the chosen path back to the user in one sentence (e.g. _"Saving to `docs/05-implementation/2026-05-linkedin-capture/frame.md` to sit under your numbered impl docs — no extra `slices/` folder needed."_) so they can override.

6. **Name the next beat.** Always end by saying: "Beat 1 is green when outcome, appetite, no-gos, out-of-scope, and contract pair are agreed. Ready for beat 2 (Contract)?"

## The five prompts

Ask one at a time. Wait for the answer. Do not batch.

### Prompt 1 — Outcome

> "In **one sentence**, present tense, what does a real user do or experience that this slice makes possible? Name the user role."

If the answer is vague ("the system supports X") — push back: who is the user? what do they observe?

### Prompt 2 — Appetite

> "What is the **budget** for this slice — not an estimate? In engineer-days. If we blow it, we will re-scope, not push."

If they answer "1 week" or "until done" — push back. Budget must be concrete and short (typically 1-3 engineer-days).

### Prompt 3 — Tribe + No-gos

> "Which Tribe is this slice in — eGov, Energy, Mobility, or Personal CRM / Local-first Desktop (PersonalFlow)? That sets the no-go preset.
> Then: what must never break for this slice to be acceptable, regardless of feature completeness? Start from the six universal categories — **accessibility, privacy, audit trail, domain conformance, performance / SLO, backward compatibility** — and apply the concrete check appropriate to your Tribe. Add slice-specific ones (PersonalFlow's default slice-specific no-go is **portability**: lossless export/import round-trip). For each, name the check that enforces it."

If they list a no-go without a check ("we want it to be secure") — push back. No check, no no-go.

If they are unsure which concrete check applies for their Tribe (e.g., "what's our energy-domain conformance check?"), name the gap explicitly in the Frame doc and flag it as a follow-up — but still require a check to be assigned (manual gate, named owner) before exiting Frame.

### Prompt 4 — Out of scope

> "Three to five things this slice will **not** do. Aggressively narrow."

If they say "everything else" — push back. Be specific. The point is to deflect future "while we're here" requests.

### Prompt 5 — Open questions + squad

> "Any questions to resolve in beat 2 (Contract), not now? And who pairs on the Contract beat? _(For a solo personal-project slice: who is the second pair of eyes you will hand the contract sketch to before beat 3, even if just for a 30-min async review?)_"

## Output format

When all five fields are answered, render the Frame doc as a single markdown block in the user's response. Use the structure from `frame-doc.md` (in the `facts-first-templates` skill). Fill in the squad metadata at the bottom (slice owner, pair, reviewer, date).

End with two things:

- A computer:// link to the saved file in the user's workspace folder.
- The exit-criteria check: "Outcome ✓ · Appetite ✓ · No-gos ✓ (all with checks) · Out-of-scope ✓ · Pair ✓ → ready for beat 2."

## Common situations

- **User has only a one-line ticket.** Fine. Frame is supposed to be short. Run all five prompts and produce the doc.
- **User has a BMAD PRD already.** Use it as input but still walk the five prompts — Frame is about distillation, not transcription.
- **User wants to skip Frame.** Push back once: "Beat 1 takes 15-30 minutes and saves days of contract drift later. Are you sure?" If they still want to skip, point them at `beat-1-frame.md` in the charter and let them decide.
- **User's input clearly spans multiple slices.** Stop and help them pick the smallest slice that ships a coherent user outcome. Frame that. Backlog the rest.

## What this skill does NOT do

- It does **not** write acceptance scenarios (that's beat 2 — use the `gherkin-bdd-tests` skill plus the `gherkin-scenario.feature` template).
- It does **not** design APIs (that's beat 2 — use the `contract-sketch.md` template).
- It does **not** write any code (that's beats 3 and 4).
- It does **not** make architecture decisions (those are ADR-on-demand, separately).

Keep this skill ruthlessly focused on producing one Frame doc per session.
