---
description: Phase 3 — break a locked spec into the smallest independently-shippable slices (one outcome = one PR) using the 5-point test and SPIDR.
argument-hint: '<path-to-spec-or-epic, or a capability description>'
---

The user wants to slice a locked specification into ordered, shippable units of
work. Invoke the `spec-to-pr-pipeline` skill (Phase 3) and produce an ordered
slice list.

## Input

`$ARGUMENTS` = a path to the spec/epic, or a capability description. If empty, ask for it.

## Method

1. **Capability map** — list the requirements + their Given/When/Then scenarios; group by domain.
2. **Walking skeleton first** — the thinnest end-to-end path that proves the architecture is slice #1.
3. **Split with SPIDR** until each candidate passes the 5-point test:
   **S**pike (unknown → investigation) · **P**ath (workflow steps; happy path first) ·
   **I**nterface (one entry point first) · **D**ata (one type/source first) ·
   **R**ules (happy path, then each rule/edge/guard). Also: defer performance
   ("make it work" then "make it fast").
4. **Contract-first** — make the shared interface (schema · API/IPC contract) an
   early slice so later slices are independently owned and never fight over shared files.
5. **Sequence by dependency + risk** — contract-defining and riskiest slices early.

## A candidate is a slice only if ALL FIVE hold

1. **One outcome** (one role, present tense). 2. **Vertical** (cuts every layer it
   needs). 3. **Owns ≥1 acceptance scenario**. 4. **Mergeable green on its own**.
2. **Fits the appetite** (RED→GREEN→PR, reviewable fast).

Too big → split again. Too trivial (no scenario) → merge into a neighbour.

## Output

An ordered table: `#` · slice outcome · SPIDR pattern · owned scenario(s) ·
depends-on · appetite. For any candidate that failed the 5-point test, show how
you split it. End with: _"Run `/softcom-ship <slice-1>` to ship the first one."_

**Anti-patterns to reject:** horizontal slices ("the DB layer", "the API") ·
no-scenario slices (that's a task) · mega-slice (epic = one PR) · contract drift
(a slice silently changes the shared interface). A sprawling change proposal /
delta is the signal to split again.
