# PRD finalize polish — structure + prose (2026-12-05)

Lenses: `bmad-review` structure, then prose. Reader: humans; style guide: Microsoft Writing Style Guide. Scope: the 2026-12-05 changes plus the low findings carried from `review-rubric-2026-12-05.md` (agent access missing from the glossary, three names for the copyable setup, "once" used in two senses). Read: this PRD exists to help UX, architecture and epic authors build the Contact-Focused Release without re-deciding scope. Structure model: requirements document (glossary, then features in user-journey order).

Check after editing: every FR ID, `[ASSUMPTION: A-n]` tag, Q number and § reference from before is still present. The only new ID mentions are the glossary links. Prettier was run on both files.

## Applied — prd.md (13 edits)

| Pass      | Where                  | Change                                                                                                                                                                                                                                                     |
| --------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| structure | §3 Glossary            | Added **Agent access** (referential: AFE consent and grants, FR-L33, FR-L30) and **Copyable setup** (one term; "manual setup" only as the FR-L33 fallback label; maps to AFE "copyable snippet"). Added "registered assistant" to the **Assistant** entry. |
| structure | §4.1                   | MOVE FR-L6 (completion step, step 3) after FR-L31 (step 2) and FR-L32 (pane), so the section follows the order of the steps. IDs are unchanged.                                                                                                            |
| structure | §4.6                   | MOVE FR-L33 directly after FR-L24, before FR-L25, so guided registration is defined before FR-L25 and its fallback refer to it.                                                                                                                            |
| prose     | FR-L6                  | "Once an assistant or local AI is ready" → "When …" (so "once" keeps one meaning: a single time).                                                                                                                                                          |
| prose     | FR-L32                 | "Ollama once ready" → "Ollama when it is ready".                                                                                                                                                                                                           |
| prose     | FR-L24 lead            | "the plan once Q3 states it" → "when Q3 states it".                                                                                                                                                                                                        |
| prose     | FR-L24 table, Claude   | "once Q3 confirms it, otherwise manual setup" → "when Q3 confirms it, otherwise the copyable setup as fallback".                                                                                                                                           |
| prose     | FR-L24 table, ChatGPT  | "manual setup if only self-registration fails" → "the copyable setup as fallback if …".                                                                                                                                                                    |
| prose     | FR-L24 Other assistant | "with the same rights as FR-L33" → "with the default rights FR-L33 grants" (clear antecedent).                                                                                                                                                             |
| prose     | FR-L31                 | "The other stays available…" moved right after "picks one now, or skips" and rewritten as "the option not picked", because the antecedent was two sentences away.                                                                                          |
| prose     | §8 AFE FR-19 row       | "a copyable snippet" → "a copyable setup ("copyable snippet" there)".                                                                                                                                                                                      |
| prose     | §8 AFE FR-11/12 row    | "(read and propose)" → "(read and propose, with default redaction)" to match FR-L33's wording.                                                                                                                                                             |
| prose     | §10 Q3                 | "Outcome decides … uses the manual-setup fallback" → "The outcome decides … falls back to the copyable setup".                                                                                                                                             |

## Applied — addendum.md (3 edits)

| Pass      | Where  | Change                                                                                                      |
| --------- | ------ | ----------------------------------------------------------------------------------------------------------- |
| structure | Header | Added: the §A reused-screens paragraph and §G were added on 2026-12-05 and not re-checked against code.     |
| prose     | §F     | "Q10, closed" → "this PRD's Q10, closed" (the PRD's Q8 also cites the AFE PRD's Q10).                       |
| prose     | §G d   | "copyable snippets" → "copyable setup snippets" (links to the glossary term; still describes today's code). |

## Declined — would change meaning or decisions

- FR-L28: merging the two "bundled model" rows and rewording "Nothing changes silently" / "Where to connect an assistant" in the onboarding-completed row changes what the dialog says.
- FR-L24 table: one status vocabulary in the platform columns (for example replacing "Goal (FR-L25)" and "Yes") sets a status the product owner has not decided.
- FR-L6: "what was imported" → "imported or created" widens what the completion step reports.
- FR-L1: saying whether skipping or closing step 3 completes onboarding is a new behaviour decision.
- FR-L22: rewording "allows no second writer" to exempt Apple Contacts sync and file import changes the scope of the rule.
- UJ-L2 / UJ-L3: naming the protagonists adds content beyond A-7.
- Agent access: the glossary entry does not settle whether it is a global switch or per-assistant. FR-L30 lists "agent access off" and "the assistant not granted" as separate cases; the product owner should decide.
- Rubric high and medium findings (FR-L28 prior agent-access row and AFE FR-11 migration prompt, SM-L1 bound owner, the FR-L32 node data model, FR-L2 partial sync, and others) are substantive and out of scope for a polish pass.
