---
name: spec-to-pr-pipeline
description: >
  Use when a team or software factory RECEIVES a specification and wants to take
  it to an open PR with minimal human review — across multiple project types.
  Provides the engine-pluggable (native Claude Code | OpenSpec | BMAD)
  Specification -> PR runbook: spec reception, the contract-check gate, SPIDR
  slicing, the per-slice gate chain (red tests -> code -> quality + new-code
  coverage + Sonar -> self-review -> same-commit drift sync -> PR), and the
  lessons-ledger beat. Trigger phrases: "spec to PR", "specification reception",
  "ship a slice", "softcom-ship", "engine-pluggable pipeline", "openspec engine",
  "how do we slice this spec", "minimal human review pipeline", "received a client spec".
---

# Specification → PR pipeline (engine-pluggable)

A reusable delivery pipeline for teams/factories that **receive specs** and ship
across **multiple project types**. The discipline (the **gates**) is constant;
the spec/generation **engine** is swappable.

> Pairs with `softcom-facts-first-squad` (charter, `/softcom-frame`,
> `/softcom-check`, sector packs). Companion command: `/softcom-ship` (per-slice
> orchestrator), `/softcom-slice` (Phase 3). Bundled gate: `new-code-coverage-gate` skill.

## Principle

The **gates are the product** (they make "minimal human review" safe); the
**engine is a commodity** you swap per project. Never mandate one engine.

```
ENGINE (pluggable, per-project)        GATES (constant, every engine)
  native   plain Claude Code           contract-check  ▸ red-tests-first ▸
  openspec spec-driven, stack-agnostic  code ▸ quality (typecheck · lint ·
  bmad     heavy discovery (greenfield) new-code coverage · Sonar) ▸
                                        self-review ▸ same-commit drift-sync ▸
                                        PR (green-facts DoD) ▸ post-PR review
```

OpenSpec / spec-kit / BMAD all produce **intent**; none verify. The gates bind
each intent line to a mechanical check — that is the whole point.

## Engine matrix

| Beat           | native                  | openspec (default for spec-given)                          | bmad (opt-in, greenfield)     |
| -------------- | ----------------------- | ---------------------------------------------------------- | ----------------------------- |
| Intake / Frame | hand-written `frame.md` | translate given spec → `openspec/specs/` + `/opsx:propose` | `create-prd` + `create-story` |
| Contract       | hand-written scenarios  | requirements (RFC-2119) + Given/When/Then                  | story ACs                     |
| Tasks          | ad hoc                  | `tasks.md`                                                 | story tasks                   |
| Spec↔code sync | manual                  | `/opsx:archive` merges delta into source-of-truth          | story status                  |
| Weight         | lowest                  | low · stack-agnostic · brownfield                          | high                          |

## Logical steps on specification reception

Human touchpoints are marked **👤**; everything else is autonomous and re-runnable.

**Phase 0 — Receive & triage.** Archive the raw spec immutably (`docs/specs/incoming/…`);
classify project type → no-go preset + default engine; note which of the six
universal no-gos (accessibility · privacy · audit · domain conformance ·
performance/SLO · backward-compat) the spec addresses.

**Phase 1 — Translate (engine intake).** Turn prose into a structured spec
(OpenSpec requirements + Given/When/Then). Keep **traceability**: every
requirement links back to the client clause.

**Phase 2 — Contract-check gate 👤.** Run `/softcom-check`: every requirement →
`fact` (with a verification method) · `commentary` · `delete`; every no-go names
a check. **👤 Client clarification loop** on the non-verifiable/ambiguous lines
_before_ code; record an assumptions register. **Lock the contract** (sign-off
per epic, not per story).

**Phase 3 — Slice.** Break the locked spec into one-outcome = one-PR slices
(see `/softcom-slice`: 5-point test · walking-skeleton-first · SPIDR · contract-first).

**Phase 4 — Per-slice loop** (`/softcom-ship <slice> [--engine=…]`). Cut
`feature/<slice>` from the integration branch, then: read `MEMORY.md` → contract
(scenarios → tests) → **facts RED** → code **GREEN** → quality (typecheck · lint ·
`coverage:diff` · Sonar) → self-review → **drift-sync** (update spec same-commit)
→ append new lessons to `MEMORY.md` → open PR with a green-facts DoD.

**Phase 5 — Post-PR gates → 👤 merge.** CI + SonarCloud + new-code coverage +
automated review all fire with no human → **👤 final review + merge**.

**Phase 6 — Archive & acceptance.** Source-of-truth spec advances; update the
traceability matrix; the Given/When/Then scenarios _are_ the client acceptance script.

**Phase 7 — Change orders / drift.** New spec version → delta proposal →
`/softcom-check` in drift mode → back to Phase 3. Spec and code always move in the
**same commit** — never defer the spec update.

## Where humans stay in the loop

1. **Phase 2** — clarify an ambiguous spec + lock the contract (per epic).
2. **Phase 5** — final PR review + merge.
3. **Phase 6 (optional)** — client acceptance against the scenarios.

Everything between is autonomous. **Two-to-three human touchpoints total.**

## The non-negotiable

If implementation diverges from the spec, fix the spec in the **same commit** —
specification debt corrupts every future AI generation cycle (stale spec →
corrupted engine output → corrupted code). The contract gate and drift-sync
enforce this mechanically.
