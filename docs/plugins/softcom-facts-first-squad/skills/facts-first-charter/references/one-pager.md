# Facts-First Squad — One-Pager

> Softcom squad charter for 3-4 engineers on a shared codebase.
> Works for eGov · Energy · Mobility Tribes.
> Print it. Stick it on the wall. Defend it.

---

## The atomic principle

**A spec is a hypothesis. A fact is a verified statement.
The source of truth is green facts on main — not the document.**

---

## THE NON-NEGOTIABLE

> **If the implementation diverges from the specification,
> update the specification. Not tomorrow. Not in the next sprint. Now.**

Specification debt compounds faster than technical debt — it corrupts
the input to every future AI generation cycle. Stale spec → corrupted
BMAD output → corrupted spec-kit plan → corrupted superpowers code.

Both directions, same commit:

- Spec changed → facts updated in the same commit.
- Code changed → spec updated in the same commit.

If you can't update the spec in the same merge — the change is not ready.

---

## The three rules

1. **Every spec line either becomes a fact or gets deleted.**
   Gherkin scenario, schema, OpenAPI contract, performance budget, or
   security gate — pick one. If none fit, it is commentary, not spec.

2. **The contract is the only thing the squad negotiates up front.**
   Schema. API contract. Acceptance scenarios. Everything else is one
   engineer's territory until the slice ships.

3. **"Done" is a list of green facts, not a narrative.**
   The PR description is a checklist of which facts now hold. Reviewers
   challenge the facts, not the prose.

---

## The 4-beat loop

| Beat         | Time          | Who              | Output                                                   |
| ------------ | ------------- | ---------------- | -------------------------------------------------------- |
| **Frame**    | 15-30 min     | Whole squad      | One outcome · appetite · no-gos                          |
| **Contract** | ½ – 1 day     | Pair             | Schema · API contract · Gherkin `.feature`               |
| **Facts**    | ½ day         | Solo owner       | Failing tests / checks — slice is constrained by red     |
| **Code**     | rest of slice | Solo owner       | Turn red facts green. Merge when green.                  |

---

## The no-go categories (Tribe layers its own check on each)

Stated once in Frame, enforced by automated checks. No PR may turn them red.
Each category is universal — the *check* varies by Tribe.

| Category                  | eGov                          | Energy                        | Mobility                       |
| ------------------------- | ----------------------------- | ----------------------------- | ------------------------------ |
| **Accessibility**         | axe-core WCAG AA              | ops dashboard a11y            | mobile app a11y                |
| **Privacy / data prot.**  | nLPD log scanner              | consumption-data RGPD scanner | passenger-data RGPD scanner    |
| **Audit trail**           | admin action log              | grid action log               | dispatch action log            |
| **Domain conformance**    | eCH-NNNN validator            | IEC 61968 / CIM validator     | GTFS / GTFS-RT validator       |
| **Performance / SLO**     | p95 latency budget            | real-time grid SLO gate       | tracking-update SLO            |
| **Backward compat.**      | contract diff vs. published   | contract diff vs. published   | contract diff vs. published    |

No check, no no-go. (See the `facts-first-sectors` skill for the exact gates per Tribe (eGov, Energy, Mobility).)

---

## The anti-patterns to name out loud

- **Spec-as-fiction** — beautiful PRD, no failing test pointing at it.
- **Negotiated implementation** — debating internal code in a PR instead of the contract.
- **Prose-DoD** — "done" written as a paragraph instead of a checklist.
- **Beat skipping** — Frame → Code with no Facts in between.
- **Contract drift** — code changes the contract without a paired contract-test change.

---

## How our tools slot in

```
   BMAD ─────────────▶  Frame
   spec-kit ─────────▶  Contract  (gate: /contract-check)
   superpowers ──────▶  Facts + Code
```

The `/contract-check` gate between *plan* and *tasks* is what stops the
spec from being fiction. Use it.

---

*Softcom Technologies — v0.1 — Facts-First Squad charter*
