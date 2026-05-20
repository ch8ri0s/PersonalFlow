---
name: contract-check
description: >
  This skill should be used when a Softcom squad has a spec, plan, BMAD
  PRD, or spec-kit plan and wants to audit it for verifiable facts before
  generating tasks or starting implementation. Trigger phrases include
  "contract check", "audit this spec", "is this spec verifiable", "check
  this PRD", "find non-verifiable claims", "review before /tasks", "is
  this spec drift", "gate between plan and tasks", "facts-first audit".
  Reads a spec / plan / PRD line by line and tags each statement as
  → fact (with the suggested verification method), → commentary
  (with a rewrite suggestion), or → delete. Emits a structured report
  and a cleaned-up version of the document.
metadata:
  version: "0.1.0"
  author: "Softcom Technologies"
---

# Contract check — the gate between plan and tasks

This skill is the enforcement mechanism for Rule 1 of the Facts-First charter: *every spec line either becomes a fact or gets deleted.*

Run it after BMAD has produced a PRD, after spec-kit has produced a plan, or whenever a long-form spec is about to become work. The skill's output is the input to the Contract beat (beat 2).

## When triggered, do this — in order

1. **Get the input.** Ask the user to paste, link, or point to the spec / plan / PRD. Accept any markdown text.

2. **Segment.** Split the document into atomic statements (one per declarative sentence or bullet). Number them.

3. **Tag each statement** using the taxonomy below.

4. **Produce a report.** A markdown table with columns: `#`, `statement`, `tag`, `verification method` (for facts) or `suggested rewrite` (for commentary) or `reason` (for delete). End with totals.

5. **Offer a cleaned doc.** A markdown rewrite of the original where every line is either tagged `→ fact` (with verification method inline) or moved under a `## Commentary` section, or removed.

6. **Render an HTML view.** After producing the MD report, automatically invoke the `facts-first-html-renderer` skill to generate a Softcom-branded HTML companion (`contract-check-report.html`). The MD remains canonical; the HTML is the scannable view. Both files are saved side-by-side in the slice folder. If running in Cowork, also offer to persist the HTML as a Cowork artifact for later re-opening.

## The tagging taxonomy

For each statement, choose exactly one:

### → fact

The statement makes an observable, verifiable claim that can be mechanically checked. For each fact, specify the **verification method**:

| Verification method            | Use when the claim is about…                                       |
| ------------------------------ | ------------------------------------------------------------------ |
| `gherkin scenario`             | User-visible behavior, business rule, audit requirement.           |
| `openapi contract test`        | HTTP API shape, status codes, error format.                        |
| `schema validator`             | Data shape (JSON schema, FormAccelerator JSON, eCH).               |
| `auth policy test`             | Authorization rule, role / permission constraint.                  |
| `log scanner test`             | "No PII in logs" or similar negative assertion on output.          |
| `axe-core check`               | Accessibility claim (WCAG).                                        |
| `performance gate`             | Latency / throughput / bundle-size budget.                         |
| `contract diff check`          | Backward-compatibility constraint.                                 |
| `property test`                | Algorithmic invariant, idempotency, commutativity.                 |
| `unit test`                    | Pure function behavior.                                            |
| `manual review gate`           | Last resort — when no automation exists. Flag for follow-up.       |

### → commentary

The statement provides context, rationale, or motivation but cannot be mechanically checked. Examples: "Citizens expect quick service." "The audit team prefers Kafka." Move these to a `## Commentary` section. Suggest a rewrite if the line is close to verifiable but vaguely phrased.

### → delete

The statement is:
- A truism ("the system should work correctly").
- Aspirational with no enforceable substance ("the code will be clean").
- A duplicate of another statement.
- An implementation detail leaked into the spec ("we will use React hooks").

Mark with the reason.

## Report format

```
## Contract-check report — <doc name>

| #   | Statement                                              | Tag          | Verification method / Note                            |
| --- | ------------------------------------------------------ | ------------ | ----------------------------------------------------- |
| 1   | "Anna can issue a residence certificate in <90 sec"    | → fact       | gherkin scenario + performance gate (p95 < 90s e2e)   |
| 2   | "Citizens expect quick service"                        | → commentary | Move to ## Commentary. Suggested rewrite: none.       |
| 3   | "The code will be clean and maintainable"              | → delete     | Aspirational, no enforceable substance.               |
| 4   | "POST /certificates returns 201 with certId, pdfUrl"   | → fact       | openapi contract test                                 |
| 5   | "No PII in logs"                                       | → fact       | log scanner test (regex: AVS, full name)              |
| 6   | "We will use React hooks"                              | → delete     | Implementation detail, not contract.                  |
| ... | ...                                                    | ...          | ...                                                   |

### Totals

- 14 facts (verification distribution: 6 gherkin, 3 openapi, 2 schema, 1 axe-core, 1 performance, 1 log scanner)
- 5 commentary
- 4 deleted
- Net: 14 verifiable claims to encode in beat 2.

### Red flags

- 3 facts use `manual review gate` — these need follow-up before merge.
- 1 fact mentions "secure" without a check — propose: auth policy test for X.
- The spec contains no audit-trail claim — Softcom defaults require one. Add.
```

## Cleaned-doc output format

A markdown rewrite of the input where every retained line is tagged inline:

```markdown
# <Original title> — cleaned

## Acceptance facts

1. Anna can issue a residence certificate in <90 seconds end-to-end.
   `→ fact: gherkin scenario + performance gate (p95 e2e < 90s)`

2. POST /certificates returns 201 with the documented shape.
   `→ fact: openapi contract test`

...

## Commentary

- Citizens expect quick service. *(context, not a contract)*
- The audit team prefers Kafka. *(rationale for ADR-0002)*

## Removed during contract-check

- "The code will be clean and maintainable" — aspirational.
- "We will use React hooks" — implementation detail.
```

## When integrated with spec-kit

Run this skill **between** `/specify` (or `/plan`) and `/tasks`. The cleaned doc replaces the input to `/tasks`. Without this gate, `/tasks` will generate work for commentary lines and aspirational fluff — which is the principal source of over-speccing.

## Drift detection mode — enforces THE NON-NEGOTIABLE

`contract-check` is also re-runnable at any point in the slice lifecycle. When run against a spec that has been around for a while, it doubles as a drift detector:

1. Re-tag every line against current reality (read the actual code / Gherkin / OpenAPI).
2. Flag any `→ fact` whose stated verification no longer matches the current implementation.
3. Flag any new behavior in the code that has no corresponding line in the spec.

The output is a list of drift points. **Per THE NON-NEGOTIABLE, every drift point must be fixed in a same-commit spec update — not a follow-up ticket.** If a fix is non-trivial, split into two PRs (spec correction, then implementation). Never leave drift to "next sprint" — specification debt compounds faster than technical debt because it corrupts the input to every future AI generation cycle.

## Universal no-go category checks

Whatever the Tribe, always verify the six universal no-go categories appear as facts. If absent, flag them as red flags in the report:

- An **audit-trail** claim.
- An **accessibility** claim with a named check (axe-core for eGov; ops-dashboard a11y for Energy; mobile a11y for Mobility — or whatever the Tribe pack specifies).
- A **privacy / data-protection** claim with a log scanner appropriate to the data class being handled.
- A **domain conformance** claim — eCH-NNNN for eGov when federal data exchange is involved, IEC 61968 / CIM for Energy, GTFS / GTFS-RT for Mobility.
- A **performance / SLO** claim with a budget and a gate.
- A **backward-compatibility** claim when the slice modifies a published contract.

Sector reference packs in the `facts-first-sectors` skill provide the exact preset for each Tribe.

## What this skill does NOT do

- It does **not** write the Gherkin scenarios — it tags which statements need scenarios. The actual writing happens in beat 2, using the `gherkin-bdd-tests` skill.
- It does **not** generate tasks — that's spec-kit's job, fed the cleaned doc.
- It does **not** approve or reject the spec on its own — it gives the squad a structured view so they can decide.
