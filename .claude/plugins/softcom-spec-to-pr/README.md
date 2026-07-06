# Softcom Spec → PR Pipeline

> Engine-pluggable **Specification → PR** pipeline for a software factory that
> **receives specs** across many project types. Turns a given spec into
> **verified facts** and an open PR with **minimal human review**.
>
> Companion to `softcom-facts-first-squad` (charter · `/softcom-frame` ·
> `/softcom-check` · sector packs). This plugin adds the **orchestration** and
> the **gates** that make hands-off delivery safe.

![Spec → PR pipeline](assets/pipeline.svg)

---

## The idea in five lines

1. The **gates** are the product — they make "minimal human review" safe. The
   **engine** (how intent is generated) is swappable.
2. `engine = native | openspec | bmad`. OpenSpec is the lean default when the
   spec is **given** to you; BMAD is opt-in for greenfield discovery.
3. The gate chain is **constant** regardless of engine: contract-check →
   red-tests-first → code → quality (typecheck · lint · **new-code coverage** ·
   Sonar) → self-review → **same-commit drift-sync** → PR.
4. **Two-to-three human touchpoints total:** lock the contract (per epic), the
   final PR review + merge, and optional client acceptance.
5. **Non-negotiable:** spec and code move in the **same commit** — stale specs
   corrupt every future AI generation cycle.

## Commands

| Command                              | What it does                                                                                                   | Use when…                                           |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `/softcom-ship <slice> [--engine=…]` | Drives one slice from contract to an open PR through the constant gate chain; stops at the PR for human merge. | You have a framed, contracted slice ready to build. |
| `/softcom-slice <spec-or-epic>`      | Breaks a locked spec into one-outcome = one-PR slices (5-point test · SPIDR · contract-first).                 | Right after the contract is locked.                 |

## Skills (auto-triggered)

| Skill                    | Triggers on…                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `spec-to-pr-pipeline`    | "spec to PR", "specification reception", "ship a slice", "engine-pluggable pipeline", "received a client spec". |
| `new-code-coverage-gate` | "new-code coverage", "patch coverage", "diff coverage", "coverage gate", "coverage:diff".                       |

## Day-in-the-life (a received spec)

```bash
# 0-2  receive → translate → gate
/softcom-check docs/specs/incoming/<client>-spec.md     # contract gate (facts-first-squad)
# 3    slice
/softcom-slice docs/specs/incoming/<client>-spec.md     # ordered slices, one outcome each
# 4    ship each slice
/softcom-ship <slice-1> --engine=openspec               # → open PR, human merges
```

## What's inside

| Path                             | Purpose                                                                    |
| -------------------------------- | -------------------------------------------------------------------------- |
| `commands/softcom-ship.md`       | Per-slice orchestrator (the centerpiece).                                  |
| `commands/softcom-slice.md`      | Phase 3 slicing helper (SPIDR · 5-point test).                             |
| `skills/spec-to-pr-pipeline/`    | The reception → PR runbook (Phases 0-7, engine matrix, human touchpoints). |
| `skills/new-code-coverage-gate/` | Patch-coverage gate + bundled `scripts/diff-coverage.cjs`.                 |
| `assets/pipeline.svg`            | The one-page visual (utility + usage).                                     |

## Install

Self-contained Claude Code plugin. Drop the directory into your plugin
marketplace (or `.claude/plugins/`) and accept; the two `/softcom-*` commands
register and the two skills auto-load on their trigger phrases. Copy
`skills/new-code-coverage-gate/scripts/diff-coverage.cjs` into your repo's
`scripts/` and wire the `coverage-gate` CI job (see that skill).

Validate:

```bash
/softcom-slice <a small spec>     # should return an ordered slice list
```

## Why it complements OpenSpec / BMAD / spec-kit (not replaces)

Those tools produce **intent** very well. None **verify**. This plugin is the
verification spine + orchestration that binds every intent line to a mechanical
check — the thing that lets you review less, not more.

---

_Softcom Technologies — Spec → PR Pipeline — v0.1.0_
