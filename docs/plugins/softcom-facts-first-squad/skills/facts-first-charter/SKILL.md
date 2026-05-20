---
name: facts-first-charter
description: >
  This skill should be used when a Softcom engineering squad (3-4 engineers
  on a shared codebase) is kicking off, struggling with spec drift, hitting
  merge/integration friction, debating "is this done?", or evaluating how to
  use BMAD / spec-kit / superpowers together. Trigger phrases include
  "facts vs spec", "squad charter", "spec drift", "spec is fiction",
  "definition of done", "verifiable acceptance", "frame a slice",
  "contract-first", "squad kickoff", "we are not moving fast enough",
  "specs and reality diverged", "BMAD plus spec-kit". Provides the
  Facts-First Squad charter and the 4-beat loop (Frame → Contract → Facts →
  Code), applicable to any Softcom delivery Tribe (eGov, Energy, Mobility).
  Sector-specific no-go presets and reference examples are layered on top
  of the universal core — three Softcom delivery Tribes (eGov, Energy,
  Mobility) plus a Personal CRM / Local-first Desktop preset for personal
  / single-user projects of the PersonalFLOW shape.
metadata:
  version: "0.2.0"
  author: "Softcom Technologies"
---

# Facts-First Squad — Charter

This skill carries the Softcom squad charter. Load it whenever a 3-4 engineer squad is being set up, is debating process, or has surfaced one of the symptoms below.

## When this charter applies

The charter is designed for the typical Softcom delivery shape, across all three delivery Tribes — and is increasingly useful at smaller scale for a single engineer working on a personal / local-first desktop project:

- 3-4 engineers (sometimes plus a QA, plus an architect on-call) collaborating on a single repository or a tightly-coupled set of repositories. *(For solo personal-project use, the squad rituals shrink to self-applied gates; the charter's rules still hold.)*
- **Any Softcom Tribe** — eGov, Energy, or Mobility. Each Tribe operates under regulated / compliance constraints, but the specifics differ. *Or* a **personal / local-first desktop project** (Personal CRM / Local-first Desktop, e.g. PersonalFLOW) where the constraints are architectural invariants rather than regulation, but no less binding. The charter is universal; the no-gos and reference examples are layered per Tribe.
- Tooling stack that includes BMAD, spec-kit, and superpowers (or equivalents) for AI-assisted specification and implementation.
- Recurring symptoms: specs drift from code after week 2; planning ceremonies eat days before any code lands; merges step on each other; "is this done?" is debated in PRs.

If those symptoms are not present, the charter still gives a useful vocabulary, but the heavier rituals can be skipped.

## The atomic principle

**A specification is a hypothesis. A fact is a verified statement that survives a mechanical check on green main. The squad's source of truth is the set of green facts the codebase carries, not the documents that describe intent.**

## The non-negotiable

> **If the implementation diverges from the specification, update the specification. Not tomorrow. Not in the next sprint. Now.**
>
> Specification debt compounds faster than technical debt because it corrupts the input to every future AI generation cycle. A stale PRD fed to BMAD, a stale plan fed to spec-kit, a stale contract handed to superpowers — each one generates work against fiction, and each downstream artifact inherits the corruption.

This rule is non-negotiable in both directions:

- **Spec changed → facts must change in the same commit.** No "we'll update the tests later." Later never comes.
- **Code or behavior changed → spec must change in the same commit.** No "the doc is out of date but the code is right." A spec that doesn't match the code is worse than no spec, because it actively misleads every future generation.

If a squad cannot update the spec in the same merge as the change, the change is not ready to merge. Re-open it.

This rule is enforced mechanically wherever possible:

- Contract diff in CI — if the published contract changes and no contract-test change exists in the same diff, the build fails.
- PR template (see `pr-description.md`) has a mandatory "Contract changes" section that must say either `None` or link the paired update.
- The `contract-check` skill is re-runnable at any time — drift is detected by running it against the current spec and getting a non-trivial delta.

Three operational rules follow from the atomic principle and the non-negotiable. Apply them in order — they cascade.

### Rule 1 — Every spec line either becomes a fact or gets deleted

If a sentence in a PRD, BMAD doc, or spec-kit plan cannot be expressed as one of:

- a Gherkin scenario that passes in CI,
- a TypeScript / JSON schema / OpenAPI contract enforced by tests,
- a performance budget enforced by a gate,
- a security or compliance check enforced by a scanner or policy,

then it is **commentary**, not specification. Commentary may stay in the doc but is explicitly marked as such. The squad never debates commentary in PRs.

This rule is what stops specs from being aspirational fiction.

### Rule 2 — The contract is the only thing the squad negotiates up front

Before parallel work starts, the squad agrees on exactly three artifacts:

1. The **schema** (for FormAccelerator: the JSON form schema; otherwise: domain model / DB schema).
2. The **API contract** (OpenAPI for HTTP; GraphQL SDL; or the explicit TypeScript interface for in-process boundaries).
3. The **acceptance scenarios** (Gherkin `.feature` files, in the repo).

Everything behind those three artifacts is one engineer's territory until the slice ships. This is what removes most merge friction in a 3-4 engineer squad — there is essentially nothing left to step on.

### Rule 3 — "Done" is a list of green facts, not a narrative

A pull request description is a checklist of which scenarios, contract tests, and budgets now hold, linked to the CI run that proves it. Reviewers challenge the facts, not the prose. If a reviewer wants something more, they propose a new fact.

This rule is what makes "is this done?" a 30-second answer.

## The 4-beat loop

Each slice (≈ 1-3 engineer-days of work) cycles through four beats. The first two are squad activities; the last two are mostly solo.

```
   ┌─────────┐     ┌──────────┐     ┌────────┐     ┌──────┐
   │  Frame  │ ──▶ │ Contract │ ──▶ │ Facts  │ ──▶ │ Code │
   └─────────┘     └──────────┘     └────────┘     └──────┘
   15-30 min        ½ – 1 day        ½ day          rest
   whole squad      pair             solo           solo
```

**Frame** (whole squad, 15-30 min) — one user outcome, the appetite (max time we will spend before re-scoping), and the **no-gos** (invariants that must hold regardless: security, audit, accessibility, schema compatibility, performance). Replaces the bulky upfront spec. See `references/beat-1-frame.md` and the template `frame-doc.md` in the templates skill.

**Contract** (a pair, ½ – 1 day) — produce the three artifacts (schema, API contract, Gherkin scenarios). BMAD/spec-kit outputs feed into this beat — not past it. Every spec line must map to a fact (Rule 1). See `references/beat-2-contract.md`.

**Facts** (solo owner, ½ day) — write the failing tests and checks *before* any production code. superpowers and Claude-Code agents shine here. By the end of this beat the slice is fully constrained by red facts. See `references/beat-3-facts.md`.

**Code** (solo owner, rest of slice) — implement against the red facts until they turn green. Merge as soon as green. See `references/beat-4-code.md`.

## How BMAD, spec-kit, and superpowers slot in

The charter does not replace existing tooling — it adds a single mandatory gate.

- **BMAD** produces the PRD, architecture, and story drafts. Use as-is in Frame. Before leaving Frame, every line of the PRD/story is tagged either `→ fact` (becomes a Gherkin scenario / contract / budget) or `→ commentary`. Any line that cannot be tagged is deleted.
- **spec-kit** generates plan and tasks. Insert a `/contract-check` pass between *plan* and *tasks* (see the `contract-check` skill in this plugin). If the plan contains non-verifiable claims, they are rewritten or deleted before tasks generation begins.
- **superpowers** drives implementation. Use it in the Facts and Code beats. The red facts written in beat 3 are the constraints superpowers operates under.

The gate is `contract-check`. It is what stops the spec from being aspirational fiction.

## Anti-patterns

The charter exists to prevent the following recurring failures. If you see one of these, name it and stop:

1. **Spec-as-fiction** — a beautiful PRD with no failing test pointing at any sentence in it.
2. **Negotiated implementation** — two engineers debating internal code structure in a PR rather than the contract.
3. **Prose-DoD** — "done" written as a paragraph instead of a checklist of green facts.
4. **Beat skipping** — going straight from Frame to Code without writing facts first.
5. **Contract drift** — production code changes the contract without a paired contract-test change.

See `references/anti-patterns.md` for the full catalog with examples.

## Tribe-specific extensions

The charter is universal. Each Tribe layers its own specifics on top — same six no-go categories, different concrete checks. The categories are:

| Category                         | Universal definition                                                |
| -------------------------------- | ------------------------------------------------------------------- |
| **Accessibility**                | The interface is usable by the population it serves.                |
| **Privacy / data protection**    | Personal data is handled according to applicable regulation.        |
| **Audit trail**                  | Every state change is recorded and attributable.                    |
| **Domain conformance**           | Outputs validate against the relevant standard / schema / protocol. |
| **Performance / reliability**    | The system meets the SLOs that matter to its users.                 |
| **Backward compatibility**       | Published contracts evolve safely.                                  |

The *concrete check* per category is what varies by Tribe. Examples below are summaries — the full standards landscape, no-go preset, worked Gherkin and contract sketch for each Tribe live in the `facts-first-sectors` skill:

- **eGov:** axe-core for WCAG AA · nLPD log scanner · eCH-NNNN schema validators · canton-specific data residency.
  When forms are involved, the FormAccelerator JSON schema *is* the contract negotiated in beat 2 — use the `form-accelerator` skill alongside this one.
- **Energy:** real-time SLO gates (grid-operation latency) · IEC 61968 / CIM conformance · meter-data integrity checks · time-synchronization assertions · safety-critical operational fences.
- **Mobility:** GTFS / GTFS-RT validators · geographic accuracy bounds · multi-modal partner contract tests · passenger-data RGPD log scanner · service-disruption fallback assertions.
- **Personal CRM / Local-first Desktop** *(e.g. PersonalFLOW)*: desktop accessibility (DialogDescription · keyboard nav · axe-core on Electron renderer) · local-first egress audit (zero outbound calls with integrations disabled) · immutable observations + soft-delete (`is_current`, `valid_to`) for audit · Knowledge Graph entity-type registry + Zod IPC contracts for domain conformance · IPC / FTS / embedding latency budgets on a 50k-entity fixture · forward-only migrations + additive contract diffs · **portability** as the canonical slice-specific no-go (lossless export/import round-trip).

The Frame doc names which Tribe's no-go preset is in effect, and the slice's facts encode the corresponding checks.

## How to use this charter as a Claude operator

When this skill triggers, do these things:

1. Identify which symptom the squad is hitting (spec drift / merge friction / unclear done / over-speccing). Name it back to them.
2. Show them the relevant beat — do not lecture the whole charter. If they are mid-slice and stuck, show beat 3 (Facts). If they are starting fresh, show beat 1 (Frame).
3. Offer the matching template from the `facts-first-templates` skill.
4. If a spec or plan is in scope, run the `contract-check` skill against it.
5. Never produce more than one page of charter prose in a single response. The point is to ship facts, not to read about facts.

## One-pager

The wall-friendly one-page version of this charter is at `references/one-pager.md`. Hand it to a squad lead during kickoff.
