---
description: Audit a spec / PRD / plan for verifiable facts — gate between /plan and /tasks, also runs in drift-detection mode
argument-hint: "<path-to-spec.md, or paste the spec inline as the argument>"
---

The user wants to audit a spec, PRD, plan, or BMAD output for verifiable facts. Invoke the `contract-check` skill.

**Parse `$ARGUMENTS`:**

- If it looks like a path that exists, read the file as the input.
- If it is multiple paragraphs of text, treat the text itself as the input.
- If it is empty or a path that doesn't exist, ask: *"Paste the spec, or give me the path to the markdown file."* and stop.

**Then run the contract-check workflow per `skills/contract-check/SKILL.md`, in order:**

1. **Segment** the document into atomic statements (one per declarative sentence or bullet). Number them.
2. **Tag each statement** as `→ fact` (with verification method), `→ commentary` (with optional rewrite suggestion), or `→ delete` (with reason).
3. **Produce a report** — a markdown table with columns: `#`, `statement`, `tag`, `verification method / note`. End with totals (counts per tag, distribution by verification method).
4. **Flag red flags** explicitly — missing audit claim, "secure" without a check, missing universal no-go categories, manual gates that need follow-up, etc.
5. **Offer a cleaned doc** — a markdown rewrite where each retained line is tagged inline; commentary moved under `## Commentary`; deletions noted under `## Removed during contract-check`.
6. **Render an HTML companion** — automatically invoke the `facts-first-html-renderer` skill against the report so the user gets both `contract-check-report.md` and `contract-check-report.html` side-by-side. The MD remains canonical.

**Universal no-go category checks (always verify):** confirm the spec carries facts for each of accessibility · privacy · audit trail · domain conformance · performance / SLO · backward compatibility. If any is missing, flag it as a red flag with a pointer to the matching Tribe pack's preset.

**Drift-detection mode:** if `$ARGUMENTS` is an older spec or the user says *"check for drift"*, re-tag every line against current reality (read the actual code / Gherkin / OpenAPI) and flag (a) facts whose verification no longer matches current implementation, (b) new behaviour in code with no spec coverage. **Per THE NON-NEGOTIABLE, every drift point must be fixed in a same-commit spec update — never deferred.**

**Save path:** save both files alongside the source spec under the slice folder. Re-use the same adaptive three-step path rule from `squad-frame`.

**End with:** *"Cleaned doc is ready. Feed this into `/tasks` (spec-kit) or hand it to your superpowers pass for beat 3. Re-run `/contract-check` anytime to catch drift."*
