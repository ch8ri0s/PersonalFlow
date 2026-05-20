---
description: Beat 1 — frame a new slice in 15-30 minutes (one Outcome · Appetite · No-gos · Out-of-scope · Open questions)
argument-hint: "<one-line description of the slice, or a path to a BMAD-PRD / story file>"
---

The user is starting a new Facts-First slice. Invoke the `squad-frame` skill and drive the Frame beat (beat 1 of the charter) end-to-end.

**Input:** `$ARGUMENTS` is either a one-line slice description, a path to a BMAD PRD / spec-kit plan / story file, or empty.

- If `$ARGUMENTS` is a path that exists, read the file and treat it as the slice's raw input.
- If `$ARGUMENTS` is a sentence, treat it as the rough outcome and refine in prompt 1.
- If `$ARGUMENTS` is empty, ask: *"What story / ticket / BMAD-PRD is this slice based on? A sentence is enough."*

**Then walk the five Frame prompts, one at a time, waiting for the answer between each:**

1. **Outcome** — one sentence, present tense, names a real user role.
2. **Appetite** — a budget in engineer-days, not an estimate.
3. **Tribe + No-gos** — pick a Tribe (eGov / Energy / Mobility / PersonalFlow). Then walk the six universal no-go categories (accessibility · privacy · audit · domain conformance · performance · backward compatibility) and ask for the concrete check per category. If the user is on a sector with a preset (Tribe is set), preload the relevant `facts-first-sectors/references/<tribe>/no-go-preset.md` and offer it as the default. **Every no-go must name its check** — no check, no no-go.
4. **Out of scope** — three to five bullets, aggressively narrow.
5. **Open questions + squad** — questions for beat 2, plus the pair on contract.

**Then produce the Frame doc** by rendering `skills/facts-first-templates/references/frame-doc.md` with the user's answers.

**Then pick the save path using the three-step adaptive rule from `skills/squad-frame/SKILL.md`:**

1. **Step 1 — Mirror the host's plural-folder vocabulary** (`docs/plans/`, `docs/stories/`, `docs/sprints/`, `docs/work-items/`, `docs/features/`) — reuse the existing noun. Do **not** add a `slices/` interstitial.
2. **Step 2 — Sit directly under a numbered or topical parent** (`docs/05-implementation/`, `docs/04-specification/`, `docs/specs/`) — drop the slice folder right under it. No `slices/` interstitial.
3. **Step 3 — Scaffold canonical `docs/slices/`** only when there is nothing to respect (flat `docs/adr/` repo, generic `docs/`, or no `docs/` at all).

Inspect the repo with a single `find docs -maxdepth 2 -type d 2>/dev/null | sort` before deciding. Echo the chosen path back in one sentence so the user can override (e.g. *"Saving to `docs/05-implementation/2026-05-linkedin-capture/frame.md` to sit under your numbered impl docs — no extra `slices/` folder needed."*).

**End with:** the exit-criteria check (*"Outcome ✓ · Appetite ✓ · No-gos ✓ (all with checks) · Out-of-scope ✓ · Pair ✓ → ready for beat 2."*) and a `/softcom-templates contract-sketch` suggestion to start beat 2.
