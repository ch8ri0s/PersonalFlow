# Beat 4 — Code

**Time-box:** the rest of the slice (within the appetite set in beat 1). **Participants:** solo slice owner. **Output:** all facts green, merged to main.

## Purpose

Turn the red facts green. Nothing else.

The novelty of this beat is that very little decision-making is left. The contract is in the repo. The acceptance scenarios are written. The tests are red. The slice is constrained. Implementation becomes a search problem with a clear stopping condition: *all facts green*.

## How to work

1. Pick one red fact. Implement the smallest thing that turns it green.
2. Run the full slice test suite — do not regress any other fact.
3. Commit. Push. Repeat.

Branches stay short — under 2 days. Trunk-based. Each commit either turns a fact from red to green, or refactors with no fact changes (then re-runs the suite to confirm no regression).

## superpowers / Claude-Code usage

The agent works well here because its task is fully grounded: *"turn this red fact green without breaking any other fact."* Hand it the failing test output and the relevant files. Resist the urge to expand its scope — let it do one fact at a time.

If the agent proposes changing the contract or the scenarios, **stop**. That is a beat-2 conversation, not a beat-4 one. Either:

- Open a quick squad chat: "the contract needs to change, here is why."
- Re-enter beat 2 briefly to amend the contract, then return to beat 4.

Never let beat 4 silently mutate the contract. That is contract drift — the highest-cost anti-pattern in the catalog.

### THE NON-NEGOTIABLE applies here, hardest

If, while implementing, you discover that the spec is wrong — the contract is incomplete, an edge case was missed, a no-go needs to be sharpened — **update the spec in the same commit**. Not in a follow-up ticket. Not "after merge." Now.

Specification debt compounds faster than technical debt because it corrupts the input to every future AI generation cycle. The agent you used in beat 3 to write the failing tests will be used again in the next slice — fed the (corrupted) spec — and will invent fiction. The fix is cheap right now and expensive in three slices.

If updating the spec is itself non-trivial, split the PR: one PR updates the spec and re-greens the contract tests; the next PR implements against the corrected spec. Both small. Both clean.

## The PR

The PR description is a checklist of facts, not a narrative. Use the `pr-description.md` template (in the `facts-first-templates` skill). Concretely:

```
## Facts now green

- [x] Scenario: Anna issues a residence certificate (happy path)
- [x] Scenario: Anna issues a certificate when citizen has no AVS (error path)
- [x] Contract test: POST /certificates returns 201 with the documented shape
- [x] axe-core: no WCAG AA violations on the new form
- [x] Log-scanner: no PII in audit logs
- [x] Performance: p95 < 800ms on staging
- [x] eCH-0094 schema validation passes
```

Reviewers challenge the facts — "did you really test the no-AVS path?" — and link to the CI run. They do not debate the prose, because there is no prose.

## Exit criteria — green to merge

- Every fact from beat 3 is green in CI.
- No-gos are all green.
- The PR description is a checklist of facts with CI links.
- One reviewer has done a fact-challenge pass (not a prose review).
- Trunk merge.

## Common mistakes

- **Implementing past the facts.** If you find yourself writing code that no red test points at — stop. Either delete the code, or write the missing fact first.
- **Refactoring while turning facts green.** Don't. Turn facts green first. Refactor in a second commit with the suite still green.
- **Long-lived branches.** Branches over 2 days mean the slice was too big. Re-scope. Cut it.
- **Skipping the PR fact-checklist.** Without it, beat 4 has no clean exit — and the next slice inherits ambiguity.

## When all facts are green

The slice is done. The next slice starts at beat 1 (Frame), not at "let me add one more thing." Resist scope creep at the very end — it is the most expensive moment to add work.
