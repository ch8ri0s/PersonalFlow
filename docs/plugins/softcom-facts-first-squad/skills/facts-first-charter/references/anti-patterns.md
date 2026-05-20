# Anti-patterns

The charter exists to prevent these recurring failures. Name them out loud when you see them — naming is half the cure.

## 0. Deferred spec update — **violation of THE NON-NEGOTIABLE**

**Symptom:** Implementation diverged from the spec. Everyone agrees the spec is now wrong. The fix is filed as a ticket, a TODO, a Slack message, a "next sprint" item. The PR merges anyway.

**Why it happens:** Updating the spec feels like overhead — the code already works. The squad treats spec maintenance as documentation rather than as input to the next AI generation cycle.

**Why it is the most damaging anti-pattern:** Specification debt compounds faster than technical debt because it corrupts the input to every future AI generation cycle. The next BMAD pass, the next spec-kit `/plan`, the next superpowers prompt — each one runs on the stale spec and produces work that diverges further. Within three slices, the spec is fiction and the squad has stopped reading it.

**How to fix:** In the same commit as the divergence, update the spec. No "later." If the spec update is itself non-trivial (more than 15 minutes of work), the PR is not ready — split it: one PR that updates the spec, then the implementation PR against the updated spec.

This is the only anti-pattern that blocks merge unconditionally.

---

## 1. Spec-as-fiction

**Symptom:** A 12-page PRD has been written and approved. No failing test in the repo points at any sentence in it.

**Why it happens:** BMAD or spec-kit produces nice prose. Prose feels like progress. The team confuses "the doc exists" with "the squad has a contract."

**How to fix:** Run `/contract-check` against the doc. Every line is either tagged `→ fact` (and a corresponding test/contract/budget exists) or `→ commentary` (and is explicitly marked) or **deleted**.

---

## 2. Negotiated implementation

**Symptom:** A PR generates 30 review comments about whether the slice should use a service class or a domain object, whether `await` or `Promise.all`, whether constants live in `config.ts` or `constants.ts`.

**Why it happens:** The squad has no contract, so the only thing left to debate is implementation taste.

**How to fix:** Stop the review. Re-enter beat 2 and define the contract that should have governed this slice. Once the contract is in the repo, implementation taste becomes the slice owner's call.

---

## 3. Prose-DoD

**Symptom:** "Done" is a paragraph in the ticket — *"The user can create a request, get notified, and see the status in the dashboard."* Whether the PR meets it requires interpretation.

**Why it happens:** Inheriting product-management conventions where "done" lives in narrative tickets.

**How to fix:** Replace the paragraph with a checklist of facts (Gherkin scenarios, contract tests, no-gos, budgets). Each item links to its CI evidence. "Done" becomes mechanical.

---

## 4. Beat skipping

**Symptom:** Frame happened. Then code happened. Acceptance scenarios are written *after* the PR is open. No-gos are checked manually before merge.

**Why it happens:** "Tests slow us down." (No, contract drift slows you down — by 3x, six weeks from now.)

**How to fix:** Treat the beats as a gate, not a suggestion. Beat 3 (Facts) must produce red tests before any production code. The squad lead enforces this — no beat 4 without beat 3.

---

## 5. Contract drift

**Symptom:** A few weeks after the contract was agreed, production code has silently changed the API shape or the schema, and no test failed because there was no contract test guarding it.

**Why it happens:** Contract tests are seen as ceremony. They get skipped during a "small" change. Then the next "small" change. Then the contract no longer means anything.

**How to fix:** This is the mechanical enforcement of THE NON-NEGOTIABLE. Every contract change requires a paired contract-test change **in the same commit**. CI runs a diff vs. the published contract — if the diff exists and no contract test was modified, the build fails. The spec doc that describes the contract is also updated in the same commit. None of these can land in a "follow-up PR."

---

## 6. Frame-as-architecture

**Symptom:** Frame meetings run 90 minutes and devolve into "should we use SQS or RabbitMQ for this?"

**Why it happens:** Engineers love solutioning. Frame is short — so the time pressure pushes the discussion into the wrong topic.

**How to fix:** Hard time-box Frame at 30 minutes. Architecture decisions go to ADR-on-demand (see the `adr-on-demand.md` template). Park any solutioning question in "open questions" — it gets answered in beat 2.

---

## 7. Appetite-as-estimate

**Symptom:** Appetite was set at 3 days. We are at day 7. We keep pushing because "almost there."

**Why it happens:** Appetite is misread as a deadline rather than a re-scoping trigger.

**How to fix:** When appetite is blown, **re-Frame the slice**, do not push. Either cut the scope (drop a no-go's scope, not the no-go itself) or accept that the slice is bigger than a slice and break it.

---

## 8. Aspirational no-gos

**Symptom:** "Accessibility AA" is in the no-go list but no axe-core check exists in CI.

**Why it happens:** Teams want to claim quality without paying for the enforcement.

**How to fix:** Every no-go in the Frame doc names the check that enforces it. No check, no no-go. (And then build the check.)

---

## 9. Solo-Contract beat

**Symptom:** One engineer wrote the contract alone. The rest of the squad first sees it during PR review.

**Why it happens:** Contract is seen as a "design task" rather than a squad-wide commitment.

**How to fix:** Beat 2 is a pair, minimum. End beat 2 with a 10-minute consent check involving the whole squad. The consent check is not a deep review — it is "any showstoppers?" If yes, fix. If no, parallelism begins.

---

## 10. The "and one more thing" merge

**Symptom:** The PR was about to merge with all facts green. Then someone said "while we're here, can we also add X?" X is added. The PR sits for two more days. New bugs appear. The slice loses its clean exit.

**Why it happens:** End-of-slice momentum is high, and adding "small" things feels efficient.

**How to fix:** Resist. Open a new ticket. Re-Frame in the next slice. Slices end clean.
