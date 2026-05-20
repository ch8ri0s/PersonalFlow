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
  version: "0.2.0"
  author: "Softcom Technologies"
---

# Squad Frame — Beat 1 action

This skill drives the Frame beat for a new slice. It is the most common entry point into the Facts-First charter.

## When triggered, do this — in order

1. **Confirm scope.** Ask the user: "What story / ticket / BMAD-PRD is this slice based on?" If they have a link or a paste, accept it. If they only have a sentence, accept it. Do not require a long document.

2. **Detect over-speccing.** If the input is a 5+ page document, say so plainly: "This is bigger than a slice. Let's pick the smallest user outcome we can ship inside one appetite and Frame that." Help them pick.

3. **Walk the five fields, one at a time.** Use the exact prompts below. Do **not** dump the whole template on them.

4. **Produce the Frame doc.** Render the `frame-doc.md` template from the `facts-first-templates` skill, filled with the user's answers.

5. **Choose the slice-doc location — adaptive to the existing repo.** Before offering a save path, inspect the user's repo and pick the *least disruptive* option using the decision tree below. Do **not** invent a new folder if a convention already exists. Confirm the choice with the user in one sentence; if they refuse, fall back to the canonical layout.

   **Adaptive decision tree:**

   | If the repo already has…                                                                                          | Save Frame to…                                                  | Notes                                                                                                |
   | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
   | `docs/05-implementation/` (numbered-section docs, e.g. PersonalFLOW)                                              | `docs/05-implementation/slices/<slice-name>/frame.md`           | Inherit the numbered convention; create the `slices/` sub-folder once.                               |
   | `docs/04-specification/` (specs but no `05-implementation/`)                                                       | `docs/04-specification/slices/<slice-name>/frame.md`            | Frame is closer to spec than to impl in this layout.                                                 |
   | `docs/specs/` or `docs/specifications/`                                                                            | `docs/specs/slices/<slice-name>/frame.md`                       | Sit next to existing specs.                                                                          |
   | `docs/adr/` or `docs/decisions/` (ADR-style flat doc layout)                                                       | `docs/slices/<slice-name>/frame.md`                             | Keep ADRs alongside; create `docs/slices/` as a peer.                                                |
   | Any `docs/` folder, no clear sub-convention                                                                       | `docs/slices/<slice-name>/frame.md`                             | The canonical layout from beat 2 templates.                                                          |
   | No `docs/` folder at all                                                                                          | **Offer to scaffold** `docs/slices/<slice-name>/` and a `docs/README.md` stub pointing at the slice. | The user opted in to Facts-First; create the minimum infra. Never write to repo root.                |
   | Monorepo with multiple package-level `docs/`                                                                       | `<package>/docs/slices/<slice-name>/frame.md` for the package the slice belongs to                  | Ask the user which package owns the slice.                                                            |

   Always echo the chosen path back to the user in one sentence (e.g. *"Saving to `docs/05-implementation/slices/2026-05-linkedin-capture/frame.md` to match this repo's numbered docs layout."*) so they can override.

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

> "Any questions to resolve in beat 2 (Contract), not now? And who pairs on the Contract beat? *(For a solo personal-project slice: who is the second pair of eyes you will hand the contract sketch to before beat 3, even if just for a 30-min async review?)*"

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
