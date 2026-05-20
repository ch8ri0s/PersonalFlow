# Beat 1 — Frame

**Time-box:** 15-30 minutes. **Participants:** whole squad. **Output:** one Frame doc per slice.

## Purpose

Replace the bulky upfront spec with the smallest possible statement of intent that the squad can still defend later. Frame is not architecture. Frame is not solutioning. Frame is "what user outcome are we chasing, how long are we willing to spend, and what must never break."

## Inputs

- BMAD-generated PRD or story (if available) — used as raw material, not as gospel.
- The latest Backlog item or ticket.
- Knowledge of the user, the regulation, the contract with the client.

## The Frame doc — five fields only

Use the `frame-doc.md` template (in the `facts-first-templates` skill). Five fields, nothing else:

1. **Outcome** — one sentence, present tense, user-visible. *"A canton agent can issue a residence certificate to a citizen in under 90 seconds end-to-end."*
2. **Appetite** — maximum time the squad will spend before re-scoping. *"3 engineer-days."* Not an estimate. A budget.
3. **No-gos** — invariants that must hold no matter what. Pull from the six universal categories (accessibility, privacy, audit, domain conformance, performance, backward compat), apply your Tribe's concrete check for each (eGov / Energy / Mobility — see the charter SKILL.md), and add slice-specific ones.
4. **Out of scope** — three to five bullets stating what this slice will *not* do. Aggressively narrow.
5. **Open questions** — questions to resolve in beat 2 (Contract), not now.

That is the entire Frame doc. If it exceeds one page, you are over-speccing.

## What Frame is NOT

- It is not a list of acceptance criteria. Those are written in beat 2 (Contract), as Gherkin scenarios.
- It is not an API design. Those go in beat 2.
- It is not an architecture decision. ADRs are written on-demand, not in Frame.
- It is not a Jira description. Frame is squad-internal — it is a shared decision, not a ticket.

## The Frame meeting — exact agenda (25 min)

| Min     | Topic                                                                                   |
| ------- | --------------------------------------------------------------------------------------- |
| 0-5     | Read the BMAD/story together. One person paraphrases the outcome.                       |
| 5-10    | Negotiate the outcome to one sentence. Write it.                                        |
| 10-15   | Set the appetite. Out loud: "are we OK spending more than X engineer-days on this?"     |
| 15-20   | List no-gos. Start from the Softcom defaults. Add slice-specific ones.                  |
| 20-25   | Out-of-scope and open questions. Pick the pair for beat 2 (Contract). Done.             |

If the meeting runs past 30 minutes, the squad is solutioning. Stop and reschedule beat 2.

## Common mistakes

- **Writing acceptance criteria in Frame.** Move them to Gherkin scenarios in beat 2.
- **Negotiating implementation details.** "Should we use Redis or Postgres?" — not a Frame topic. Park it.
- **No-gos that are not enforceable.** A no-go that can't be checked automatically is wishful thinking. Either find a check or drop it. (If your Tribe doesn't yet have an off-the-shelf check for a given category, name the manual gate explicitly and track building the automated one.)
- **Appetite as estimate.** Appetite is a budget. If you blow it, re-scope, do not push.

## Exit criteria — green to enter beat 2

- One-sentence outcome agreed and written.
- Appetite agreed and written.
- No-gos listed, each with a named check (test, scanner, validator).
- Out-of-scope listed.
- Pair named for beat 2.

If any of those is missing, do not start beat 2. Frame again tomorrow.
