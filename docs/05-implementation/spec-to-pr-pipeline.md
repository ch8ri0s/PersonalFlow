# Specification → PR pipeline (engine-pluggable, spec-given factory)

> Reusable delivery pipeline for a software factory that **receives specs** and
> ships across **multiple project types**. Discipline (the gates) is constant;
> the spec/generation **engine** is pluggable. PersonalFLOW is one instance.
>
> Companion artifacts: `MEMORY.md` (lessons ledger) · `ADR-014` (new-code
> coverage gate) · the softcom Facts-First charter (`/softcom-charter`).

## Principle

The **gates** are the product (what makes "minimal human review" safe); the
**engine** is a commodity you swap per project. Never mandate one engine.

```
ENGINE (pluggable, per-project)            GATES (constant, every engine)
  native   plain Claude Code               contract-check (/softcom-check)
  openspec spec-driven, stack-agnostic  ▶  red-tests-first  ▶  quality
  bmad     heavy discovery (greenfield)     (typecheck · lint · patch-coverage
                                             ADR-014 · Sonar) ▶ self-review ▶
                                             drift-sync ▶ PR ▶ post-PR review
```

## Engine matrix — what each provides per beat

| Beat | native | **openspec** (default for spec-given) | bmad (opt-in, greenfield) |
| --- | --- | --- | --- |
| Intake / Frame | hand-written `frame.md` | translate given spec → `openspec/specs/` + `/opsx:propose` | `create-prd` + `create-story` |
| Contract | hand-written scenarios | OpenSpec requirements (RFC-2119) + Given/When/Then | story ACs |
| Tasks | ad hoc | `tasks.md` from the proposal | story tasks |
| Spec↔code sync | manual | `/opsx:archive` merges delta into source-of-truth | story status |
| Weight | lowest | low, stack-agnostic, brownfield | high (53 skills) |

**The gates do not change with the engine.** OpenSpec's Given/When/Then
scenarios are the raw material the contract-check gate turns into *executable*
facts — OpenSpec has no test/acceptance gate of its own.

## Logical steps on specification reception

Human touchpoints are marked **👤**. Everything else is autonomous.

### Phase 0 — Receive & triage
0.1 **Archive the raw spec immutably** → `docs/specs/incoming/<client>-<project>-<date>.<ext>` (PDF/docx/md as received). This is the contractual record; never edit it.
0.2 **Classify project type / Tribe** → selects the no-go preset (`/softcom-sectors <tribe>`) and the default engine (usually `openspec`).
0.3 **Smell test:** is it a spec or a wish-list? Note which of the six universal no-gos (accessibility · privacy · audit · domain conformance · performance/SLO · backward-compat) the client spec even addresses.

### Phase 1 — Translate to a structured spec (openspec intake)
1.1 `openspec init` (new repo) or reuse the layout.
1.2 **Translate** the prose into `openspec/specs/` — requirements (`must/shall`) + Given/When/Then scenarios, organized by domain. AI-assisted.
1.3 **Traceability:** every requirement carries a back-link to the client-spec clause (`req-id ↔ §clause`). Non-negotiable for a factory (sign-off, change orders, disputes).

### Phase 2 — Contract-check gate 👤 (the one upstream human gate)
2.1 Run **`/softcom-check`** on the translated spec: every requirement/scenario → `fact` (with a verification method) · `commentary` · `delete`.
2.2 Enforce the six no-gos: each must name a concrete check; a missing one is a red flag.
2.3 **👤 Client clarification loop:** the contract-check report's non-verifiable / ambiguous / missing-acceptance lines become the clarification list sent to the client **before any code**. Record answers in an **assumptions register**. This is where the factory stops building the wrong thing on a vague spec — the highest-leverage human step.
2.4 **Lock the contract:** surviving scenarios are the executable acceptance set; client (or PM) signs off **per epic/capability**, not per story.

### Phase 3 — Slice
3.1 Break the locked spec into **slices = one outcome each = one PR** (`/opsx:propose` per capability or `/softcom-frame`).
3.2 Each slice carries: outcome · appetite · no-gos (from the Tribe preset) · out-of-scope.

### Phase 4 — Per-slice autonomous loop (`/softcom-ship <slice> --engine=openspec`)
Cut `feature/<slice>` from the integration branch, then per slice:
`read MEMORY.md (gotchas)` → contract (scenarios→tests) → **facts RED** → code **GREEN** → quality (`typecheck` · `lint` · `coverage:diff` · Sonar) → self-review → **drift-sync** (`/opsx:archive` updates the spec in the *same* PR) → append new lessons to `MEMORY.md` → open PR with a green-facts DoD.

### Phase 5 — Post-PR automated gates → 👤 merge
CI (lint+SonarJS · typecheck · repo-coverage invariant · `npm audit` · unit · e2e) · **SonarCloud Automatic Analysis** · **patch-coverage gate (ADR-014)** · **automated Claude review** all fire with no human. → **👤 final review + merge.**

### Phase 6 — Archive & acceptance
6.1 Merge advances the source-of-truth spec (delta already archived in the PR).
6.2 Update the **traceability matrix** (clause ↔ requirement ↔ test ↔ PR).
6.3 Optional **👤 client acceptance**: the Given/When/Then scenarios *are* the acceptance script — demo/replay them.

### Phase 7 — Change orders & drift
New spec version → delta change proposal → **`/softcom-check` in drift mode** → back into Phase 3. Non-negotiable: spec and code move in the *same* commit; never defer the spec update.

## `/softcom-ship` orchestrator contract (for when it's built)

```
/softcom-ship <slice-id-or-path> [--engine=native|openspec|bmad] [--base=<branch>] [--enforce-coverage]
```
- **Auto-detects** the engine: `openspec/` present → openspec; `_bmad/` + sprint-status → bmad; else native. `--engine` overrides.
- **Runs the constant gate chain** regardless of engine (Phase 4).
- **Reads `MEMORY.md`** at frame; **appends** lessons at self-review (same PR).
- **Stops at the open PR** (human merges). Never auto-merges by default.
- **Branch policy:** one `feature/<slice>` per slice cut from the integration
  branch, so the patch-coverage gate grades only that slice.

## Where humans stay in the loop (factory view)
1. **Phase 2.3/2.4** — clarify an ambiguous client spec + lock the contract (per epic).
2. **Phase 5** — final PR review + merge.
3. **Phase 6 (optional)** — client acceptance against the scenarios.
Everything between is autonomous and re-runnable.
