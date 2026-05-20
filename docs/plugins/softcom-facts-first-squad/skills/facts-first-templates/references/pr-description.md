# <Slice name> — PR

> Facts-First DoD checklist. The body of this PR is a list of green facts,
> not a narrative. Reviewers challenge the facts, not the prose.

**Tribe:** eGov | Energy | Mobility
**Frame doc:** `docs/slices/<slice-name>/frame.md`
**Contract:** `specs/<contract file appropriate to Tribe>`
**Scenarios:** `docs/slices/<slice-name>/scenarios.feature`
**Appetite:** <X engineer-days> · **Spent:** <Y engineer-days>
**CI run:** <link>

---

## Facts now green

*Example items below are from an eGov slice. Replace with your slice's
actual scenarios and contract assertions.*

### Acceptance scenarios

- [ ] **Happy path** — `<scenario name from your .feature file>`
- [ ] **Error path** — `<error scenario name>`
- [ ] **Edge case** — `<edge case scenario name>`

### Contract

- [ ] `<endpoint or message>` matches documented shape — *contract test green*
- [ ] Contract diff vs. previous version is **additive only** — *backward-compat check green*
- [ ] Domain schema validates the new fields — *schema validator green*

### No-gos (six universal categories — fill the row for your Tribe)

- [ ] **Accessibility** — <check name for your Tribe> : <result>
- [ ] **Privacy / data protection** — <log scanner / RGPD-class test> : <result>
- [ ] **Audit trail** — Gherkin assertion green: `Then an audit record is written...`
- [ ] **Domain conformance** — <eCH-NNNN (eGov) / IEC 61968 (Energy) / GTFS-RT (Mobility)> : <result>
- [ ] **Performance / SLO** — <budget> : <observed>
- [ ] **Backward compatibility** — contract diff check: <result>

### Internal invariants (if any)

- [ ] *<property test name>* — green

---

## Out of scope

*State explicitly what this PR does NOT do. Anything not listed here as a
green fact and not explicitly out of scope is a gap — call it out.*

- <e.g. "Bulk-issue endpoint — out of scope, tracked in #1234.">
- <e.g. "Mobile redesign — out of scope, tracked in #5678.">

---

## Contract changes — **MANDATORY**

*THE NON-NEGOTIABLE: if implementation diverged from spec, the spec is
updated in this same PR. Not in a follow-up. Now.*

- [ ] Spec / PRD / plan reflects what this PR actually does — verified.
- [ ] OpenAPI / schema / Gherkin updated in this PR (or `None`).
- [ ] Paired contract-test change linked: <commit hash / line range>, or `N/A`.
- [ ] No "spec update follow-up ticket" exists. (If one is needed, this PR
      is not ready — split it.)

If you cannot tick all four, **do not merge**. Update the spec, then come back.

---

## Reviewer checklist (fact-challenge, not prose review)

- [ ] Are the listed facts actually green in the linked CI run?
- [ ] Are there outcomes from the Frame doc with **no** corresponding green fact in this PR?
- [ ] If the contract changed, does a contract-test change exist in the same diff?
- [ ] **Does the spec still match the code after this PR?** (THE NON-NEGOTIABLE)
- [ ] Is the slice within appetite (or has it been re-Framed)?
- [ ] Anything observably true that is **not** covered by a fact? — propose a new fact.

---

*Facts-First v0.1 — Softcom Technologies*
